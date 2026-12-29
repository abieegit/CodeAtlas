import { Flow } from "../../contracts/flow.contract";
import { GraphData, GraphNode } from "../../models/graph.types";

export interface ImpactCandidate {
    id: string;
    label: string;
    file: string;
    kind: string;
}

export interface ImpactHit {
    id: string;
    label: string;
    file: string;
    startLine: number;
    endLine: number;
    reason: string;
}

export interface SuggestedFile {
    path: string;
    layer: string;
    reason: string;
}

export interface ImpactVerdict {
    level: "Easy" | "Medium" | "Risky";
    sentences: string[];
    estimate: string;
    formula: string;
}

const SECRET = /(^|\/)\.env|secret|credential/i;
const SOURCE = /\.(jsx?|tsx?)$/i;

export function isSecretPath(filePath: string): boolean {
    return SECRET.test(filePath.replace(/\\/g, "/"));
}

export function listCandidates(graph: GraphData, flows: Flow[]): ImpactCandidate[] {
    const candidates: ImpactCandidate[] = [];
    const seen = new Set<string>();

    for (const node of graph.nodes) {
        if (node.type === "Repository" || node.type === "Directory") {
            continue;
        }
        if (isSecretPath(node.filePath) || !SOURCE.test(node.filePath)) {
            continue;
        }
        if (seen.has(node.id)) {
            continue;
        }
        seen.add(node.id);
        candidates.push({
            id: node.id,
            label: node.name,
            file: node.filePath,
            kind: node.type
        });
    }

    for (const flow of flows) {
        for (const step of flow.steps) {
            const id = step.entityId || `flow:${flow.id}:${step.id}`;
            if (seen.has(id) || isSecretPath(step.evidence.file)) {
                continue;
            }
            seen.add(id);
            candidates.push({
                id,
                label: step.label,
                file: step.evidence.file,
                kind: step.kind
            });
        }
    }

    return candidates;
}

export function matchStarts(requirement: string, candidates: ImpactCandidate[]): string[] {
    const words = requirement
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((word) => word.length > 3);
    const scored = candidates
        .map((candidate) => {
            const haystack = `${candidate.label} ${candidate.file}`.toLowerCase();
            const score = words.filter((word) => haystack.includes(word)).length;
            return { id: candidate.id, score };
        })
        .filter((item) => item.score > 0)
        .sort((left, right) => right.score - left.score);
    return scored.slice(0, 6).map((item) => item.id);
}

export function keepKnownIds(ids: string[], candidates: ImpactCandidate[]): string[] {
    const known = new Set(candidates.map((candidate) => candidate.id));
    return [...new Set(ids.filter((id) => known.has(id)))];
}

function nodeById(graph: GraphData): Map<string, GraphNode> {
    return new Map(graph.nodes.map((node) => [node.id, node]));
}

/**
 * Walks real CALLS, IMPORTS and EXTENDS edges from the confirmed starts.
 * Both directions are followed, up to three steps, so the change set stays
 * tied to connections that exist in the stored graph.
 */
export function traceImpact(
    graph: GraphData,
    flows: Flow[],
    startIds: string[]
): ImpactHit[] {
    const nodes = nodeById(graph);
    const neighbours = new Map<string, Array<{ id: string; reason: string }>>();

    const link = (from: string, to: string, reason: string) => {
        const list = neighbours.get(from) ?? [];
        list.push({ id: to, reason });
        neighbours.set(from, list);
    };

    for (const relationship of graph.relationships) {
        if (relationship.type === "CONTAINS") {
            continue;
        }
        link(relationship.source, relationship.target, `uses this through ${relationship.type}`);
        link(relationship.target, relationship.source, `is used by a ${relationship.type} connection`);
    }

    for (const flow of flows) {
        for (const edge of flow.edges) {
            const from = flow.steps.find((step) => step.id === edge.from)?.entityId;
            const to = flow.steps.find((step) => step.id === edge.to)?.entityId;
            if (from && to) {
                link(from, to, `is on the flow "${flow.title}"`);
                link(to, from, `is on the flow "${flow.title}"`);
            }
        }
    }

    const hits = new Map<string, ImpactHit>();
    const queue: Array<{ id: string; depth: number }> = [];

    for (const id of startIds) {
        queue.push({ id, depth: 0 });
        const node = nodes.get(id);
        hits.set(id, {
            id,
            label: node?.name ?? id,
            file: node?.filePath ?? "",
            startLine: node?.startLine ?? 1,
            endLine: node?.endLine ?? 1,
            reason: "Matched the requirement."
        });
    }

    while (queue.length > 0) {
        const current = queue.shift()!;
        if (current.depth >= 3) {
            continue;
        }
        for (const next of neighbours.get(current.id) ?? []) {
            if (hits.has(next.id)) {
                continue;
            }
            const node = nodes.get(next.id);
            if (node && isSecretPath(node.filePath)) {
                continue;
            }
            hits.set(next.id, {
                id: next.id,
                label: node?.name ?? next.id,
                file: node?.filePath ?? "",
                startLine: node?.startLine ?? 1,
                endLine: node?.endLine ?? 1,
                reason: next.reason
            });
            queue.push({ id: next.id, depth: current.depth + 1 });
        }
    }

    return [...hits.values()];
}

export function touchedFlows(flows: Flow[], hits: ImpactHit[]): string[] {
    const ids = new Set(hits.map((hit) => hit.id));
    const files = new Set(hits.map((hit) => hit.file).filter(Boolean));
    return flows
        .filter((flow) =>
            flow.steps.some((step) => ids.has(step.entityId) || files.has(step.evidence.file))
        )
        .map((flow) => flow.title);
}

export function buildVerdict(
    hits: ImpactHit[],
    flows: string[],
    incomplete: boolean,
    newFileCount: number
): ImpactVerdict {
    const files = new Set(hits.map((hit) => hit.file).filter(Boolean));
    const dependents = hits.filter((hit) => hit.reason.startsWith("is used by")).length;
    let level: ImpactVerdict["level"] = "Easy";
    if (incomplete || dependents > 12 || files.size > 12) {
        level = "Risky";
    } else if (files.size > 5 || dependents > 4 || flows.length > 3) {
        level = "Medium";
    }

    const hours = 1 + files.size * 0.5 + newFileCount;
    const sentences = [
        `This change touches ${hits.length} places in ${files.size} files.`,
        `${dependents} of those places are used by other code in the stored graph.`,
        flows.length > 0
            ? `It touches these flows: ${flows.join(", ")}.`
            : "No stored flow uses the affected files.",
        incomplete
            ? "Map may be incomplete here, so some connections may be missing."
            : "The walk used only stored graph and flow connections."
    ];

    return {
        level,
        sentences,
        estimate: `About ${hours} hours for one developer.`,
        formula: `1 hour base + 0.5 hour per affected file (${files.size}) + 1 hour per new file (${newFileCount}).`
    };
}

export function keepNewFiles(
    suggested: SuggestedFile[],
    graph: GraphData
): SuggestedFile[] {
    const existing = new Set(
        graph.nodes
            .filter((node) => node.type === "File")
            .map((node) => node.filePath.replace(/\\/g, "/").toLowerCase())
    );
    return suggested.filter((file) => {
        const path = file.path.replace(/\\/g, "/");
        return SOURCE.test(path) && !isSecretPath(path) && !existing.has(path.toLowerCase());
    });
}

export function scrubMarkdown(
    markdown: string,
    graph: GraphData,
    newFiles: SuggestedFile[]
): string {
    const known = new Set(
        graph.nodes.map((node) => node.filePath.replace(/\\/g, "/").toLowerCase())
    );
    for (const file of newFiles) {
        known.add(file.path.replace(/\\/g, "/").toLowerCase());
    }

    return markdown.replace(/[\w./-]+\.(?:jsx?|tsx?)/g, (token) => {
        const normalised = token.replace(/\\/g, "/").toLowerCase();
        if (known.has(normalised) || [...known].some((file) => file.endsWith("/" + normalised) || file === normalised)) {
            return token;
        }
        return `${token} (removed: not in this repo)`;
    });
}

export function fallbackMarkdown(input: {
    requirement: string;
    hits: ImpactHit[];
    newFiles: SuggestedFile[];
    verdict: ImpactVerdict;
    flows: string[];
}): string {
    const files = [...new Set(input.hits.map((hit) => hit.file).filter(Boolean))];
    return [
        "# Change plan",
        "",
        "## Requirement",
        input.requirement,
        "",
        "## Files to change",
        ...files.map((file) => `- ${file}`),
        "",
        "## Existing code to reuse",
        ...input.hits.slice(0, 12).map((hit) => `- ${hit.label} in ${hit.file}:${hit.startLine} — ${hit.reason}`),
        "",
        "## New files",
        ...(input.newFiles.length > 0
            ? input.newFiles.map((file) => `- ${file.path} (new) — ${file.reason}`)
            : ["- None suggested."]),
        "",
        "## Steps",
        "1. Read the files listed above.",
        "2. Reuse the named functions.",
        "3. Add the new files only where marked new.",
        "4. Keep unrelated files unchanged.",
        "",
        "## Flows touched",
        ...(input.flows.length > 0 ? input.flows.map((flow) => `- ${flow}`) : ["- None."]),
        "",
        "## How to check",
        "Run the existing app and exercise the touched flows.",
        "",
        `Verdict: ${input.verdict.level}. ${input.verdict.estimate}`,
        input.verdict.formula
    ].join("\n");
}
