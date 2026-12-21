import { Flow } from "../../contracts/flow.contract";
import { GraphData } from "../../models/graph.types";
import { chatComplete, llmDisabled, parseJsonCompletion } from "../analysis/llm.client";
import { fetchGraph } from "../graph.service";
import { readFlowResult } from "../flows/flow.store";
import {
    buildVerdict,
    fallbackMarkdown,
    isSecretPath,
    keepKnownIds,
    keepNewFiles,
    listCandidates,
    matchStarts,
    scrubMarkdown,
    SuggestedFile,
    traceImpact,
    touchedFlows
} from "./impact.engine";
import { readImpact, saveImpact, StoredImpact } from "./impact.store";

interface UnderstandJson {
    understood?: string[];
    startIds?: string[];
}

interface SuggestJson {
    newFiles?: SuggestedFile[];
}

function summaryLines(graph: GraphData, flows: Flow[]): string {
    const files = graph.nodes.filter((node) => node.type === "File" && !isSecretPath(node.filePath));
    return [
        `Files: ${files.length}`,
        `Flows: ${flows.map((flow) => flow.title).join("; ") || "none"}`,
        `Sample files: ${files.slice(0, 20).map((file) => file.filePath).join(", ")}`
    ].join("\n");
}

function snippets(graph: GraphData, ids: string[]): string {
    return graph.nodes
        .filter((node) => ids.includes(node.id) && node.sourceSnippet && !isSecretPath(node.filePath))
        .slice(0, 6)
        .map((node) => `${node.filePath}:${node.startLine} ${node.name}\n${node.sourceSnippet}`)
        .join("\n\n");
}

async function loadRepo(repositoryId: string, userId: string): Promise<{ graph: GraphData; flows: Flow[]; incomplete: boolean }> {
    const graph = await fetchGraph(repositoryId);
    const stored = await readFlowResult(repositoryId, userId);
    return {
        graph,
        flows: stored?.flows ?? [],
        incomplete: !stored || Boolean(stored.stats.unsupportedReason) || graph.nodes.length === 0
    };
}

export async function understandRequirement(
    repositoryId: string,
    userId: string,
    requirement: string
): Promise<Record<string, unknown>> {
    const { graph, flows, incomplete } = await loadRepo(repositoryId, userId);
    const candidates = listCandidates(graph, flows);
    let startIds = matchStarts(requirement, candidates);
    let understood = startIds.map((id) => candidates.find((candidate) => candidate.id === id)?.label ?? id);
    let usedModel = false;

    if (!llmDisabled()) {
        try {
            const completion = await chatComplete([
                {
                    role: "system",
                    content: "Pick starting points only from the candidate list. Return JSON {\"understood\": string[], \"startIds\": string[]}. Use only ids from the list."
                },
                {
                    role: "user",
                    content: `Requirement:\n${requirement}\n\nRepo:\n${summaryLines(graph, flows)}\n\nCandidates:\n${candidates.slice(0, 180).map((candidate) => `${candidate.id} | ${candidate.label} | ${candidate.file} | ${candidate.kind}`).join("\n")}`
                }
            ], { maxTokens: 700 });
            const parsed = parseJsonCompletion<UnderstandJson>(completion);
            const kept = keepKnownIds(parsed.startIds ?? [], candidates);
            if (kept.length > 0) {
                startIds = kept;
                understood = (parsed.understood ?? []).filter((item) => typeof item === "string").slice(0, 8);
                usedModel = true;
            }
        } catch {
            usedModel = false;
        }
    }

    const payload = {
        requirement,
        understood,
        startIds,
        candidates: startIds.map((id) => candidates.find((candidate) => candidate.id === id)).filter(Boolean),
        incomplete,
        usedModel
    };

    await saveImpact({
        repositoryId,
        userId,
        requirement,
        payload,
        markdown: "",
        updatedAt: new Date().toISOString()
    });

    return payload;
}

export async function checkImpact(
    repositoryId: string,
    userId: string,
    requirement: string,
    startIds: string[]
): Promise<Record<string, unknown>> {
    const { graph, flows, incomplete } = await loadRepo(repositoryId, userId);
    const candidates = listCandidates(graph, flows);
    const starts = keepKnownIds(startIds, candidates);
    const hits = traceImpact(graph, flows, starts);
    const flowsTouched = touchedFlows(flows, hits);
    let newFiles: SuggestedFile[] = [];

    if (!llmDisabled()) {
        try {
            const completion = await chatComplete([
                {
                    role: "system",
                    content: "Suggest only new source files that do not exist. Return JSON {\"newFiles\":[{\"path\":\"\",\"layer\":\"services\",\"reason\":\"\"}]}. layer must be one of routes, pages, components, handlers, endpoints, controllers, services, data."
                },
                {
                    role: "user",
                    content: `Requirement:\n${requirement}\n\nExisting files:\n${graph.nodes.filter((node) => node.type === "File").map((node) => node.filePath).slice(0, 80).join("\n")}\n\nAffected:\n${hits.slice(0, 20).map((hit) => `${hit.label} ${hit.file}`).join("\n")}\n\nSnippets:\n${snippets(graph, hits.map((hit) => hit.id))}`
                }
            ], { maxTokens: 500 });
            newFiles = keepNewFiles(parseJsonCompletion<SuggestJson>(completion).newFiles ?? [], graph);
        } catch {
            newFiles = [];
        }
    }

    const verdict = buildVerdict(hits, flowsTouched, incomplete, newFiles.length);
    const payload = {
        requirement,
        startIds: starts,
        hits,
        newFiles,
        flows: flowsTouched,
        verdict,
        incomplete
    };

    await saveImpact({
        repositoryId,
        userId,
        requirement,
        payload,
        markdown: "",
        updatedAt: new Date().toISOString()
    });

    return payload;
}

export async function exportImpact(
    repositoryId: string,
    userId: string
): Promise<StoredImpact> {
    const saved = await readImpact(repositoryId, userId);
    if (!saved || !Array.isArray(saved.payload.hits)) {
        throw new Error("Check impact before exporting.");
    }

    const { graph } = await loadRepo(repositoryId, userId);
    const hits = saved.payload.hits as ReturnType<typeof traceImpact>;
    const newFiles = (saved.payload.newFiles as SuggestedFile[]) ?? [];
    const verdict = saved.payload.verdict as ReturnType<typeof buildVerdict>;
    const flows = (saved.payload.flows as string[]) ?? [];
    let markdown = fallbackMarkdown({
        requirement: saved.requirement,
        hits,
        newFiles,
        verdict,
        flows
    });

    if (!llmDisabled()) {
        try {
            const completion = await chatComplete([
                {
                    role: "system",
                    content: "Write one Markdown plan with these headings: Requirement, Stack and folders, Existing code to reuse, Files to change, New files, Steps, Open questions, Do not touch, How to check. Name only files from the provided lists. Mark new files with (new)."
                },
                {
                    role: "user",
                    content: JSON.stringify({
                        requirement: saved.requirement,
                        hits,
                        newFiles,
                        verdict,
                        flows,
                        files: graph.nodes.filter((node) => node.type === "File").map((node) => node.filePath).slice(0, 80)
                    })
                }
            ], { maxTokens: 1400 });
            markdown = scrubMarkdown(completion, graph, newFiles);
        } catch {
            markdown = fallbackMarkdown({
                requirement: saved.requirement,
                hits,
                newFiles,
                verdict,
                flows
            });
        }
    }

    const record: StoredImpact = {
        ...saved,
        markdown,
        updatedAt: new Date().toISOString()
    };
    await saveImpact(record);
    return record;
}

export async function loadImpact(repositoryId: string, userId: string): Promise<StoredImpact | null> {
    return readImpact(repositoryId, userId);
}
