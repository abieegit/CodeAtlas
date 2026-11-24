import { GraphData, GraphNode } from "../../models/graph.types";

import { buildWorkflows } from "./workflow.service";

import {
    EntryType,
    Workflow,
    WorkflowPath,
    WorkflowStep
} from "./workflow.types";

import {
    Journey,
    JourneyBranch,
    JourneyEdge,
    JourneyEdgeType,
    JourneyEvidenceRef,
    JourneySourceReference,
    JourneyStage,
    StageCategory
} from "./journey.types";

import { validateJourney } from "./journey-validation";

/*
 * Build 8.2 — Journey Intelligence.
 *
 * Turns the existing per-entry workflows into business journeys made of
 * business *stages*. It never invents connections: stages come from real
 * workflow steps (each with entity + source reference), and separate
 * workflows are only merged when they share identifiable graph entities.
 */

const VERB_MAP: Record<string, string> = {
    calc: "Calculate",
    calculate: "Calculate",
    get: "Load",
    fetch: "Load",
    load: "Load",
    create: "Create",
    add: "Add",
    update: "Update",
    save: "Save",
    delete: "Delete",
    remove: "Remove",
    verify: "Verify",
    validate: "Validate",
    check: "Check",
    submit: "Submit",
    send: "Send",
    login: "Log in",
    logout: "Log out",
    register: "Register",
    book: "Book",
    pay: "Pay",
    checkout: "Checkout",
    cancel: "Cancel",
    find: "Find",
    search: "Search"
};

function splitWords(raw: string): string[] {
    return raw
        .replace(/[._-]+/g, " ")
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .trim()
        .split(/\s+/)
        .filter(Boolean);
}

function humanize(raw: string): string {

    const words = splitWords(raw.trim());

    if (words.length === 0) {
        return raw;
    }

    const verb = VERB_MAP[words[0].toLowerCase()];
    words[0] = verb ?? words[0];
    words[0] = words[0].charAt(0).toUpperCase() + words[0].slice(1);
    return words.join(" ");
}

const ROUTE_RE = /^(GET|POST|PUT|PATCH|DELETE)\s+(.+)$/i;

function routeSentence(label: string): string {

    const match = ROUTE_RE.exec(label.trim());

    if (!match) {
        return humanize(label);
    }

    const method = match[1].toUpperCase();
    const segments = match[2]
        .split("?")[0]
        .split("/")
        .filter(Boolean)
        .filter((segment) => !segment.startsWith(":") && !/^\d+$/.test(segment));
    const resource = segments[segments.length - 1] ?? "data";
    const one = resource.endsWith("s") ? resource.slice(0, -1) : resource;
    const article = /^[aeiou]/i.test(one) ? "an" : "a";

    switch (method) {
        case "GET":
            return `Loads ${resource}`;
        case "POST":
            return `Creates ${article} ${one}`;
        case "PUT":
        case "PATCH":
            return `Updates ${article} ${one}`;
        case "DELETE":
            return `Deletes ${article} ${one}`;
        default:
            return `Calls ${resource}`;
    }
}

function dbSentence(label: string): string {

    const match = /^(\w+)\(([^)]*)\)/.exec(label);
    const method = match?.[1] ?? "";
    const model = match?.[2] && match[2] !== "?" ? match[2] : "";
    const on = model ? ` the ${model}` : " the data";

    if (["find", "findOne", "findById", "countDocuments", "exists"].includes(method)) {
        return `Checks${on}`;
    }
    if (["updateOne", "updateMany", "findByIdAndUpdate", "findOneAndUpdate", "replaceOne"].includes(method)) {
        return `Updates${on}`;
    }
    if (["deleteOne", "deleteMany", "findByIdAndDelete", "findOneAndDelete"].includes(method)) {
        return `Deletes${on}`;
    }
    return `Saves${on}`;
}

function navSentence(label: string): string {
    const target = label.replace(/^navigate\s*/i, "").trim();
    return target === "" || target === "(dynamic)"
        ? "Goes to the next page"
        : `Opens ${target.replace(/^\/+/, "") || "the page"}`;
}

function stepSentence(step: WorkflowStep): string {

    switch (step.kind) {
        case "route":
            return routeSentence(step.label);
        case "database":
            return dbSentence(step.label);
        case "navigation":
            return navSentence(step.label);
        case "state":
            return humanize(step.label.replace(/^(state|set)\s+/i, ""));
        case "terminal":
            return "Finishes";
        case "error":
            return "Something fails";
        case "boundary":
            return "Crosses into the server";
        case "entry":
        case "function":
        default:
            return humanize(
                step.label.replace(/\s*\(await\)\s*$/i, "").replace(/\s*—\s*call path\s*$/i, "")
            );
    }
}

function categoryOf(step: WorkflowStep, entryType?: EntryType): StageCategory {

    if (
        step.branch &&
        step.branch !== "unconditional" &&
        step.kind !== "terminal" &&
        step.kind !== "error"
    ) {
        return "decision";
    }

    switch (step.kind) {
        case "database":
            return "data";
        case "navigation":
        case "terminal":
        case "error":
            return "outcome";
        case "route":
        case "boundary":
            return "backend";
        case "entry":
            if (entryType === "ui_event" || entryType === "frontend_route") {
                return "user_action";
            }
            if (entryType === "api_route" || entryType === "route") {
                return "backend";
            }
            return "processing";
        case "state":
        case "function":
        default:
            return "processing";
    }
}

function stepEvidence(step: WorkflowStep): JourneyEvidenceRef {

    const kind: JourneyEvidenceRef["kind"] =
        step.kind === "route"
            ? "route"
            : step.kind === "database"
              ? "database"
              : step.kind === "navigation"
                ? "navigation"
                : step.kind === "state"
                  ? "state"
                  : "entity";

    return {
        kind,
        id: step.entityId ?? null,
        filePath: step.filePath,
        line: step.line,
        label: step.label
    };
}

function stepSource(
    step: WorkflowStep,
    nodeById: Map<string, GraphNode>
): JourneySourceReference {

    const node = step.entityId ? nodeById.get(step.entityId) : undefined;

    return {
        filePath: step.filePath,
        startLine: step.line,
        endLine: Math.max(step.line, node?.endLine ?? step.line)
    };
}

function plainPathLabel(path: WorkflowPath): string {
    if (path.kind === "error") {
        return "If it fails";
    }
    if (path.id === "path:return") {
        return "When it finishes";
    }
    if (path.condition && path.condition !== "") {
        return `If ${path.condition}`;
    }
    return "Other path";
}

function orderedSteps(workflow: Workflow): WorkflowStep[] {

    const main =
        workflow.paths.find((path) => path.id === "path:main") ??
        workflow.paths.find((path) => path.kind === "main") ??
        workflow.paths[0];

    const byKey = new Map(workflow.steps.map((step) => [step.key, step]));

    const ordered = (main?.stepKeys ?? [])
        .map((key) => byKey.get(key))
        .filter((step): step is WorkflowStep => Boolean(step));

    return ordered.length > 0
        ? ordered
        : [...workflow.steps].sort((a, b) => a.line - b.line);
}

interface StageGroup {
    category: StageCategory;
    steps: WorkflowStep[];
}

function groupSteps(
    steps: WorkflowStep[],
    entryType?: EntryType
): StageGroup[] {

    const groups: StageGroup[] = [];

    for (const step of steps) {
        const category = categoryOf(step, entryType);
        const last = groups[groups.length - 1];

        if (last && last.category === category) {
            last.steps.push(step);
        } else {
            groups.push({ category, steps: [step] });
        }
    }

    return groups;
}

function edgeTypeFor(
    from: StageGroup,
    to: StageGroup
): JourneyEdgeType {

    if (from.steps.some((step) => step.kind === "navigation")) {
        return "navigation";
    }
    if (to.steps.some((step) => step.kind === "route")) {
        return "http";
    }
    if (to.category === "data") {
        return "data";
    }
    if (
        to.steps.some(
            (step) => step.branch && step.branch !== "unconditional"
        )
    ) {
        return "branch";
    }
    return "call";
}

function journeyFromWorkflow(
    repository: string,
    workflow: Workflow,
    graph: GraphData
): Journey {

    const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
    const groups = groupSteps(orderedSteps(workflow), workflow.entryType);

    const stepStage = new Map<string, string>();
    const stages: JourneyStage[] = groups.map((group, index) => {

        const id = `stage:${index}`;
        group.steps.forEach((step) => stepStage.set(step.key, id));

        const first = group.steps[0];
        const description = group.steps
            .map(stepSentence)
            .slice(0, 3)
            .join(" · ");

        return {
            id,
            label: stepSentence(first),
            description,
            category: group.category,
            evidenceRefs: group.steps.map(stepEvidence),
            sourceReferences: group.steps.map((step) => stepSource(step, nodeById))
        };
    });

    const edges: JourneyEdge[] = [];

    for (let index = 1; index < groups.length; index += 1) {
        const from = groups[index - 1];
        const to = groups[index];
        const targetFirst = to.steps[0];

        edges.push({
            id: `edge:${index - 1}:${index}`,
            sourceStageId: stages[index - 1].id,
            targetStageId: stages[index].id,
            relationshipType: edgeTypeFor(from, to),
            condition: targetFirst.condition,
            provenance: [...stages[index - 1].evidenceRefs, ...stages[index].evidenceRefs].slice(0, 4)
        });
    }

    const branches: JourneyBranch[] = [];

    for (const path of workflow.paths) {
        if (path.id === "path:main" || path.id === "path:all" || path.id === "path:return") {
            continue;
        }
        const pathStageIds = [
            ...new Set(
                path.stepKeys
                    .map((key) => stepStage.get(key))
                    .filter((id): id is string => Boolean(id))
            )
        ];
        if (pathStageIds.length === 0) {
            continue;
        }
        branches.push({
            id: `branch:${path.id}`,
            stageId: stages[0]?.id ?? "",
            label: plainPathLabel(path),
            condition: path.condition,
            pathStageIds,
            evidenceRefs: []
        });
    }

    const routeStep = workflow.steps.find((step) => step.kind === "route");
    const entryStep =
        workflow.steps.find((step) => step.key === workflow.entryKey) ??
        workflow.steps[0];

    const title = routeStep
        ? routeSentence(routeStep.label)
        : humanize(
              (entryStep?.label ?? workflow.title).replace(/\s*—\s*call path\s*$/i, "")
          );

    const completeness =
        workflow.provenance.truncated ||
        workflow.steps.some((step) => step.evidence !== "resolved")
            ? "partial"
            : "complete";

    return {
        id: `journey:${workflow.id}`,
        repository,
        title,
        description: stages.map((stage) => stage.label).slice(0, 4).join(" → "),
        stages,
        edges,
        branches,
        provenance: stages.flatMap((stage) => stage.evidenceRefs).slice(0, 12),
        completeness,
        confidence: workflow.confidence ?? "medium",
        entryType: workflow.entryType,
        rankingScore: workflow.rankingScore,
        workflowIds: [workflow.id],
        evidenceVersion: workflow.provenance.evidenceVersion
    };
}

function entityIdsOf(journey: Journey): Set<string> {
    const ids = new Set<string>();
    for (const stage of journey.stages) {
        for (const evidence of stage.evidenceRefs) {
            if (evidence.kind === "entity" && evidence.id) {
                ids.add(evidence.id);
            }
        }
    }
    return ids;
}

function primaryEntityOf(stage: JourneyStage): string | null {
    const evidence = stage.evidenceRefs.find(
        (entry) => entry.kind === "entity" && entry.id
    );
    return evidence?.id ?? null;
}

/** Merges journeys that share at least two real graph entities. */
function mergeClusters(journeys: Journey[]): Journey[] {

    const clusters: number[] = journeys.map((_, index) => index);

    const find = (index: number): number => {
        let current = index;
        while (clusters[current] !== current) {
            current = clusters[current];
        }
        return current;
    };

    const union = (a: number, b: number): void => {
        const rootA = find(a);
        const rootB = find(b);
        if (rootA !== rootB) {
            clusters[rootB] = rootA;
        }
    };

    const entitySets = journeys.map(entityIdsOf);

    for (let a = 0; a < journeys.length; a += 1) {
        for (let b = a + 1; b < journeys.length; b += 1) {
            let shared = 0;
            for (const id of entitySets[a]) {
                if (entitySets[b].has(id)) {
                    shared += 1;
                }
            }
            if (shared >= 2) {
                union(a, b);
            }
        }
    }

    const groups = new Map<number, number[]>();
    for (let index = 0; index < journeys.length; index += 1) {
        const root = find(index);
        groups.set(root, [...(groups.get(root) ?? []), index]);
    }

    const result: Journey[] = [];

    for (const indices of groups.values()) {
        if (indices.length === 1) {
            result.push(journeys[indices[0]]);
            continue;
        }
        result.push(mergeJourneys(indices.map((index) => journeys[index])));
    }

    return result;
}

function mergeJourneys(members: Journey[]): Journey {

    const stageByKey = new Map<string, JourneyStage>();
    const remap = new Map<string, string>();

    for (const journey of members) {
        for (const stage of journey.stages) {
            const key = primaryEntityOf(stage) ?? `${journey.id}:${stage.id}`;
            const stageId = stageByKey.has(key)
                ? stageByKey.get(key)!.id
                : `stage:${key.replace(/[^a-zA-Z0-9._-]+/g, "-")}`;

            if (!stageByKey.has(key)) {
                stageByKey.set(key, { ...stage, id: stageId });
            }
            remap.set(stage.id, stageId);
        }
    }

    const stages = [...stageByKey.values()];

    const edgeMap = new Map<string, JourneyEdge>();
    for (const journey of members) {
        for (const edge of journey.edges) {
            const source = remap.get(edge.sourceStageId);
            const target = remap.get(edge.targetStageId);
            if (!source || !target || source === target) {
                continue;
            }
            edgeMap.set(`${source}|${target}|${edge.relationshipType}`, {
                ...edge,
                sourceStageId: source,
                targetStageId: target
            });
        }
    }

    const branchMap = new Map<string, JourneyBranch>();
    for (const journey of members) {
        for (const branch of journey.branches) {
            const stageId = remap.get(branch.stageId) ?? branch.stageId;
            branchMap.set(`${branch.label}|${stageId}`, {
                ...branch,
                stageId,
                pathStageIds: [
                    ...new Set(
                        branch.pathStageIds
                            .map((id) => remap.get(id))
                            .filter((id): id is string => Boolean(id))
                    )
                ]
            });
        }
    }

    const first = members[0];

    return {
        ...first,
        id: `journey:merged:${first.id.replace(/^journey:/, "")}`,
        description: stages.map((stage) => stage.label).slice(0, 4).join(" → "),
        stages,
        edges: [...edgeMap.values()],
        branches: [...branchMap.values()],
        provenance: [
            ...first.provenance,
            {
                kind: "step",
                label: `merged ${members.length} workflows by shared entities`
            }
        ],
        completeness: "partial",
        workflowIds: members.flatMap((journey) => journey.workflowIds)
    };
}

/**
 * Builds validated business journeys from the stored graph. The graph is the
 * single source of evidence; invalid stages/edges are dropped by
 * journey-validation, never displayed.
 */
export function buildJourneys(
    repository: string,
    graph: GraphData
): Journey[] {

    const workflows = buildWorkflows(repository, graph);
    const nodeIds = new Set(graph.nodes.map((node) => node.id));
    const fileSet = new Set(
        graph.nodes
            .filter((node) => node.type === "File")
            .map((node) => node.filePath)
    );

    const base = workflows.map((workflow) =>
        journeyFromWorkflow(repository, workflow, graph)
    );

    const merged = mergeClusters(base);

    const validated: Journey[] = [];

    for (const journey of merged) {
        const result = validateJourney(journey, nodeIds, fileSet);
        if (result.valid) {
            validated.push(result.journey);
        }
    }

    return validated.sort(
        (a, b) =>
            (b.rankingScore ?? b.stages.length) -
                (a.rankingScore ?? a.stages.length) ||
            a.id.localeCompare(b.id)
    );
}
