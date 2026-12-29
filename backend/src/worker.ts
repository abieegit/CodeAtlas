import * as fs from "fs";
import * as path from "path";

import { pipeline } from "stream/promises";

import { env } from "./config/env";
import { assertSupabaseConfigured } from "./database/supabase";
import { neo4jDriver } from "./database/neo4j";

import { buildFlows } from "./services/flows/build-flows";
import { saveFlowResult } from "./services/flows/flow.store";
import { extractZip } from "./services/ingestion.service";
import type { ExtractedRepository } from "./services/ingestion.service";
import { analyzeAndStore } from "./services/parser.service";
import { findSourceFiles } from "./services/repository.service";
import {
    assertR2Configured,
    getZipStream
} from "./services/storage.service";
import {
    claimNextJob,
    exhaustJob,
    updateJobProgress,
    type AnalysisJob
} from "./services/jobs.service";
import {
    findRepositoryForUser,
    updateRepositoryOutcome
} from "./services/repositories.service";

import {
    ensureDirectory,
    removeDirectoryIfExists,
    removeFileIfExists
} from "./utils/file.utils";

/*
 * CodeAtlas analysis worker (Build 07).
 *
 * A SEPARATE process from the API. It claims pending jobs atomically from
 * PostgreSQL, downloads the source ZIP from the private R2 bucket, extracts
 * and analyses it with the EXISTING pipeline (analyzeAndStore), persists the
 * graph, then updates the job and repository rows. Jobs are processed
 * sequentially; shutdown is graceful. It never logs secrets, tokens, source
 * contents or object bodies.
 */

/** A problem that retrying cannot fix (bad archive, unsupported repository). */
class PermanentJobError extends Error {}

/* Coarse stage boundaries — each value is a real completed step, not a fake. */
const PROGRESS = {
    downloading: 10,
    extracting: 25,
    parsing: 50,
    persisting: 90,
    completed: 100
} as const;

let running = true;

function log(message: string): void {
    console.log(`[worker] ${message}`);
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

/* Exported for tests; the worker itself calls it from the poll loop. */
export async function processJob(job: AnalysisJob): Promise<void> {

    const repository = await findRepositoryForUser(
        job.repository_id,
        job.user_id
    );

    if (!repository || !repository.source_object_key) {
        await exhaustJob(
            job.id,
            "The source archive could not be located.",
            job.max_attempts
        );
        return;
    }

    const objectKey = repository.source_object_key;
    const zipPath = path.join(env.uploadsDir, `${job.repository_id}.zip`);

    let extractionDir: string | undefined;
    const stageLog: Array<{ stage: string; startedAt: string; endedAt: string }> = [];
    const markStage = async (
        stage: string,
        progress: number,
        stageDetail?: string
    ) => {
        const now = new Date().toISOString();
        const previous = stageLog[stageLog.length - 1];
        if (previous && previous.endedAt === previous.startedAt) {
            previous.endedAt = now;
        }
        stageLog.push({ stage, startedAt: now, endedAt: now });
        log(`job ${job.id} ${stage}${stageDetail ? `: ${stageDetail}` : ""}`);
        await updateJobProgress(job.id, {
            status: "processing",
            stage,
            progress,
            stageDetail: stageDetail ?? null,
            stageLog: stageLog.map((entry) => ({ ...entry }))
        });
    };

    try {

        ensureDirectory(env.uploadsDir);

        /* --- downloading --- */
        await markStage("downloading", PROGRESS.downloading);

        const stream = await getZipStream(objectKey);
        await pipeline(stream, fs.createWriteStream(zipPath));

        /* --- extracting (archive problems are permanent) --- */
        await markStage("extracting", PROGRESS.extracting);

        let extracted: ExtractedRepository;

        try {
            extracted = await extractZip(zipPath, repository.name);
        } catch (error) {
            throw new PermanentJobError(
                `The archive could not be read: ${(error as Error).message}`
            );
        }

        extractionDir = extracted.extractionDir;

        const sourceCount = findSourceFiles(extracted.repositoryPath).length;

        if (sourceCount === 0) {
            throw new PermanentJobError(
                "No supported JavaScript/TypeScript files were found in the archive."
            );
        }

        log(`job ${job.id} parsing ${sourceCount} source files`);

        /* --- parsing / building the graph (one existing call) --- */
        await markStage("parsing", PROGRESS.parsing, `Parsing 0 of ${sourceCount} files`);

        const result = await analyzeAndStore(
            extracted.repositoryPath,
            repository.name,
            job.repository_id,
            (done, total) => {
                const current = stageLog[stageLog.length - 1];
                void updateJobProgress(job.id, {
                    status: "processing",
                    stage: "parsing",
                    progress: PROGRESS.parsing,
                    stageDetail: `Parsing ${done} of ${total} files`,
                    stageLog: current ? [...stageLog.slice(0, -1), current] : stageLog
                });
            }
        );

        /* --- persisting the outcome --- */
        await markStage("building_graph", PROGRESS.persisting);

        let flowWarning: string | null = null;
        let flowCount = 0;
        try {
            await markStage("tracing_flows", 95, "Tracing flows");
            const built = buildFlows(result.graph);
            flowCount = built.flows.length;
            await saveFlowResult({
                repositoryId: job.repository_id,
                userId: job.user_id,
                schemaVersion: 3,
                flows: built.flows,
                stats: {
                    flowCount: built.flows.length,
                    hiddenNoiseRoots: built.hidden,
                    totalRoots: built.totalRoots,
                    evidenceFailures: built.evidenceFailures,
                    unsupportedReason: built.unsupportedReason
                },
                computedAt: new Date().toISOString()
            });
        } catch (error) {
            flowWarning = `Flow tracing failed: ${(error as Error).message}`;
        }

        const endedAt = new Date().toISOString();
        await updateRepositoryOutcome(job.repository_id, job.user_id, {
            status: "completed",
            graphPersisted: result.persisted,
            nodeCount: result.graph.nodes.length,
            relationshipCount: result.graph.relationships.length,
            summary: {
                fileCount: sourceCount,
                nodeCount: result.graph.nodes.length,
                relationshipCount: result.graph.relationships.length,
                flowCount,
                analysedAt: endedAt
            }
        });

        const finishedAt = new Date().toISOString();
        const open = stageLog[stageLog.length - 1];
        if (open) {
            open.endedAt = finishedAt;
        }
        stageLog.push({ stage: "completed", startedAt: finishedAt, endedAt: finishedAt });
        await updateJobProgress(job.id, {
            status: "completed",
            stage: "completed",
            progress: PROGRESS.completed,
            errorMessage: flowWarning,
            stageDetail: flowWarning,
            stageLog
        });

        log(`job ${job.id} completed (${result.graph.nodes.length} nodes).`);

    } catch (error) {

        const permanent = error instanceof PermanentJobError;

        try {
            await updateRepositoryOutcome(job.repository_id, job.user_id, {
                status: "failed"
            });
        } catch (updateError) {
            log(`could not mark repository failed: ${(updateError as Error).message}`);
        }

        if (permanent) {
            await exhaustJob(
                job.id,
                (error as Error).message,
                job.max_attempts
            );
        } else {
            await updateJobProgress(job.id, {
                status: "failed",
                stage: "failed",
                errorMessage: "Analysis failed. It can be retried."
            });
        }

        log(`job ${job.id} failed: ${(error as Error).message}`);

    } finally {

        removeFileIfExists(zipPath);

        if (extractionDir) {
            removeDirectoryIfExists(extractionDir);
        }
    }
}

async function main(): Promise<void> {

    /* The worker cannot function without Supabase or R2 — fail fast. */
    assertSupabaseConfigured();
    assertR2Configured();
    ensureDirectory(env.uploadsDir);

    log(
        `started; polling every ${env.worker.pollIntervalMs}ms ` +
            `(stale threshold ${env.worker.staleSeconds}s).`
    );

    while (running) {

        let claimed = false;

        try {
            const job = await claimNextJob(env.worker.staleSeconds);

            if (job) {
                claimed = true;
                log(
                    `claimed job ${job.id} (attempt ${job.attempt_count}/${job.max_attempts}).`
                );
                await processJob(job);
            }
        } catch (error) {
            log(`loop error: ${(error as Error).message}`);
        }

        /*
         * Sleep only when the queue is empty. After finishing a job, claim the
         * next one immediately so back-to-back uploads are not delayed by the
         * poll interval.
         */
        if (running && !claimed) {
            await sleep(env.worker.pollIntervalMs);
        }
    }

    log("shutting down.");

    try {
        await neo4jDriver.close();
    } catch {
        /* best effort */
    }

    process.exit(0);
}

process.on("SIGINT", () => {
    running = false;
});

process.on("SIGTERM", () => {
    running = false;
});

if (require.main === module) {
    void main();
}
