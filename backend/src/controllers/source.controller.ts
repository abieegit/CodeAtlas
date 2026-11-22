import * as fs from "fs";
import * as path from "path";

import { Readable } from "stream";

import { pipeline } from "stream/promises";

import { NextFunction, Request, Response } from "express";

import unzipper from "unzipper";

import { env } from "../config/env";
import { fetchGraph } from "../services/graph.service";
import { findRepositoryForUser } from "../services/repositories.service";
import { getZipStream } from "../services/storage.service";

import { ensureDirectory, removeFileIfExists } from "../utils/file.utils";

/*
 * Build 08 — secure source retrieval for the Coremation "open source" panel.
 *
 * The uploaded archive lives in private R2 (Build 07) and the extracted files
 * are not retained, so we read the requested file from that archive. Security:
 *   - requireAuth + repository ownership (a foreign repo is a 404);
 *   - the requested path must be a File node in THIS repository's stored graph
 *     (so arbitrary archive entries such as package.json/secrets are denied);
 *   - path traversal segments are rejected;
 *   - the file is read with a hard byte cap and a bounded line range.
 */

const MAX_SOURCE_BYTES = 512 * 1024;
const MAX_LINE_RANGE = 400;

interface Collected {
    buffer: Buffer;
    truncated: boolean;
}

function collectCapped(stream: Readable, cap: number): Promise<Collected> {

    return new Promise((resolve, reject) => {

        const chunks: Buffer[] = [];
        let total = 0;
        let settled = false;

        const finish = (truncated: boolean): void => {
            if (settled) {
                return;
            }
            settled = true;
            resolve({ buffer: Buffer.concat(chunks), truncated });
        };

        stream.on("data", (chunk: Buffer) => {
            if (settled) {
                return;
            }
            total += chunk.length;
            if (total > cap) {
                stream.pause();
                finish(true);
                return;
            }
            chunks.push(chunk);
        });

        stream.on("end", () => finish(false));
        stream.on("error", reject);
    });
}

export async function getSourceFile(
    request: Request,
    response: Response,
    next: NextFunction
): Promise<void> {

    try {

        const userId = request.user?.id;

        if (!userId) {
            response.status(401).json({ error: "Missing bearer token" });
            return;
        }

        const repositoryId =
            typeof request.params.repositoryId === "string"
                ? request.params.repositoryId
                : "";
        const requestedPath =
            typeof request.query.path === "string" ? request.query.path : "";

        if (repositoryId === "" || requestedPath === "") {
            response.status(400).json({
                error: "A repositoryId and a path query parameter are required."
            });
            return;
        }

        const repository = await findRepositoryForUser(repositoryId, userId);

        if (!repository || !repository.source_object_key) {
            response.status(404).json({ error: "Source not available." });
            return;
        }

        const normalized = requestedPath
            .replace(/\\/g, "/")
            .replace(/^\/+/, "");

        if (
            normalized === "" ||
            path.isAbsolute(normalized) ||
            normalized.split("/").some(
                (segment) => segment === ".." || segment === "."
            )
        ) {
            response.status(400).json({ error: "Invalid source path." });
            return;
        }

        /* The path must be a real File node in this repository's graph. */
        const graph = await fetchGraph(repositoryId);

        const fileNode = graph.nodes.find(
            (node) => node.type === "File" && node.filePath === normalized
        );

        if (!fileNode) {
            response.status(404).json({ error: "Source not available." });
            return;
        }

        const startRaw = Number(request.query.start);
        const endRaw = Number(request.query.end);

        const startLine =
            Number.isFinite(startRaw) && startRaw > 0
                ? Math.trunc(startRaw)
                : Math.max(1, fileNode.startLine || 1);
        const endLine =
            Number.isFinite(endRaw) && endRaw > 0
                ? Math.trunc(endRaw)
                : Math.max(startLine, fileNode.endLine || startLine);

        if (
            endLine < startLine ||
            endLine - startLine + 1 > MAX_LINE_RANGE
        ) {
            response.status(400).json({ error: "Invalid line range." });
            return;
        }

        ensureDirectory(env.uploadsDir);

        const tempZip = path.join(
            env.uploadsDir,
            `source-${repositoryId}-${Date.now()}.zip`
        );

        try {

            const stream = await getZipStream(repository.source_object_key);
            await pipeline(stream, fs.createWriteStream(tempZip));

            const archive = await unzipper.Open.file(tempZip);

            const entry = archive.files.find(
                (file) =>
                    file.type === "File" &&
                    file.path.replace(/\\/g, "/") === normalized
            );

            if (!entry) {
                response.status(404).json({ error: "Source not available." });
                return;
            }

            const collected = await collectCapped(
                entry.stream(),
                MAX_SOURCE_BYTES
            );

            if (collected.truncated) {
                response.status(413).json({
                    error: "Source file is too large to display."
                });
                return;
            }

            const allLines = collected.buffer
                .toString("utf8")
                .split(/\r?\n/);

            const lines = allLines.slice(
                startLine - 1,
                Math.min(allLines.length, endLine)
            );

            response.json({
                path: normalized,
                startLine,
                endLine: startLine + Math.max(0, lines.length - 1),
                lines
            });

        } finally {
            removeFileIfExists(tempZip);
        }

    } catch (error) {
        next(error);
    }
}
