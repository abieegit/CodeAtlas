import * as fs from "fs";
import * as path from "path";

process.env.LLM_DISABLED = "true";

import { analyzeRepository } from "../services/analysis.service";
import { buildFlows } from "../services/flows/build-flows";
import { extractZip } from "../services/ingestion.service";
import { findSourceFiles } from "../services/repository.service";

const repoRoot = path.resolve(__dirname, "../../..");

function fail(message: string): never {
    console.error(message);
    process.exit(1);
}

function parseArgs(argv: string[]): { input: string; out: string } {
    let out = "";
    const positionals: string[] = [];

    for (let index = 0; index < argv.length; index += 1) {
        const arg = argv[index];
        if (arg === "--out") {
            out = argv[index + 1] ?? "";
            index += 1;
            continue;
        }
        if (arg.startsWith("--out=")) {
            out = arg.slice("--out=".length);
            continue;
        }
        positionals.push(arg);
    }

    /*
     * npm on Windows drops a bare --out flag. The second positional
     * is the output directory in that case.
     */
    if (out === "" && positionals.length === 2) {
        out = positionals.pop() ?? "";
    }

    if (positionals.length !== 1 || out === "") {
        fail(
            "Usage: npm run analyze:local -- <folderOrZip> --out=out/<name>"
        );
    }

    return { input: positionals[0], out };
}

function resolveInput(input: string): string {
    if (path.isAbsolute(input)) {
        return input;
    }
    const fromCwd = path.resolve(process.cwd(), input);
    if (fs.existsSync(fromCwd)) {
        return fromCwd;
    }
    return path.resolve(repoRoot, input);
}

async function main(): Promise<void> {
    const { input, out } = parseArgs(process.argv.slice(2));
    const source = resolveInput(input);

    if (!fs.existsSync(source)) {
        fail(`No such path: ${source}`);
    }

    let root = source;
    let extractionDir = "";

    if (source.toLowerCase().endsWith(".zip")) {
        const extracted = await extractZip(source, path.basename(source));
        root = extracted.repositoryPath;
        extractionDir = extracted.extractionDir;
    }

    try {
        const started = Date.now();
        const name = path.basename(root);
        const graph = analyzeRepository(root, name);
        const built = buildFlows(graph);
        const durationMs = Date.now() - started;
        const files = findSourceFiles(root);

        const nodeCounts: Record<string, number> = {};
        for (const node of graph.nodes) {
            nodeCounts[node.type] = (nodeCounts[node.type] ?? 0) + 1;
        }

        const document = {
            engine: "v2-flows",
            repo: name,
            source: path.relative(repoRoot, source).replace(/\\/g, "/"),
            fileCount: files.length,
            nodeCount: graph.nodes.length,
            relationshipCount: graph.relationships.length,
            nodeCounts,
            flowCount: built.flows.length,
            hiddenNoiseRoots: built.hidden,
            totalRoots: built.totalRoots,
            unsupportedReason: built.unsupportedReason,
            evidenceFailures: built.evidenceFailures,
            durationMs,
            flows: built.flows.map((flow) => ({
                id: flow.id,
                title: flow.title,
                actor: flow.actor,
                group: flow.group,
                score: flow.score,
                layers: flow.layers,
                summary: flow.summary,
                gapCount: flow.stats.gapCount
            })),
            predicted: built.flows.map((flow) => ({
                id: flow.id,
                main: flow.group === "Main flows",
                entry: {
                    file: flow.entry.evidence.file,
                    symbol: flow.entry.label
                },
                steps: flow.steps.map((step) => ({
                    file: step.evidence.file,
                    symbol: step.evidence.symbol,
                    kind: step.kind,
                    label: step.label,
                    route: step.kind === "route" ? step.label : undefined,
                    model: step.kind === "database" ? step.label.split(" ").slice(1).join(" ") : undefined,
                    navigation: step.kind === "navigation" ? step.label : undefined,
                    external: step.kind === "external" ? step.label : undefined
                })),
                edges: flow.edges.map((edge) => ({ kind: edge.kind, label: edge.label }))
            }))
        };

        const outDir = path.resolve(repoRoot, out);
        fs.mkdirSync(outDir, { recursive: true });
        fs.writeFileSync(
            path.join(outDir, "analysis.json"),
            JSON.stringify(document, null, 2)
        );

        console.log(
            [
                `repo: ${name}`,
                `files: ${document.fileCount}`,
                `nodes: ${document.nodeCount}`,
                `relationships: ${document.relationshipCount}`,
                `flows: ${document.flowCount}`,
                `hiddenNoiseRoots: ${document.hiddenNoiseRoots}`,
                `timeMs: ${document.durationMs}`,
                `wrote: ${path.relative(repoRoot, path.join(outDir, "analysis.json"))}`
            ].join("\n")
        );
    } finally {
        if (extractionDir) {
            fs.rmSync(extractionDir, { recursive: true, force: true });
        }
    }
}

main().catch((error: unknown) => {
    fail(error instanceof Error ? error.message : String(error));
});
