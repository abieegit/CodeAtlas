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

import { buildRouteTable, resolvePathToEntity } from "./route-table";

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

    let words = splitWords(raw.trim());

    if (words.length === 0) {
        return raw;
    }

    /* `handleSubmit` / `onCheckout` → the action, not the wrapper name. */
    if (words.length > 1 && /^(handle|on)$/i.test(words[0])) {
        words = words.slice(1);
    }

    const verb = VERB_MAP[words[0].toLowerCase()];
    words[0] = verb ?? words[0];
    words[0] = words[0].charAt(0).toUpperCase() + words[0].slice(1);
    return words.join(" ");
}

const FLOW_NAMES: Array<[RegExp, string]> = [
    [/check\s*out|payment|stripe/, "Checkout"],
    [/sign\s*up|register/, "Sign up"],
    [/log\s*in|sign\s*in/, "Log in"],
    [/log\s*out|sign\s*out/, "Log out"],
    [/cart/, "Cart"],
    [/order/, "Order"],
    [/product/, "Product"],
    [/search/, "Search"]
];

function flowTitle(workflow: Workflow, stages: JourneyStage[]): string {

    const blob = `${workflow.title} ${stages.map((stage) => stage.label).join(" ")}`.toLowerCase();

    for (const [pattern, name] of FLOW_NAMES) {
        if (pattern.test(blob)) {
            return `${name} flow`;
        }
    }

    return stages[0]?.label || humanize(workflow.title);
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

function prettyDestination(target: string): string {

    const bare = target.split("?")[0].replace(/^\/+|\/+$/g, "");

    if (bare === "" || bare === "index" || bare === "home") {
        return "the home screen";
    }

    const words = bare
        .replace(/userlogin/gi, "user login")
        .replace(/adminlogin/gi, "admin login")
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/[-_./]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();

    return words === "" ? "the next screen" : words;
}

function navSentence(label: string): string {
    const target = label.replace(/^navigate\s*/i, "").trim();
    if (target === "" || target === "(dynamic)") {
        return "Goes to the next screen";
    }
    return `Opens ${prettyDestination(target)}`;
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

    const byKey = new Map(workflow.steps.map((step) => [step.key, step]));

    const collect = (keys: string[]): WorkflowStep[] =>
        keys
            .map((key) => byKey.get(key))
            .filter((step): step is WorkflowStep => Boolean(step));

    const main =
        workflow.paths.find((path) => path.id === "path:main") ??
        workflow.paths.find((path) => path.kind === "main");

    const mainSteps = collect(main?.stepKeys ?? []);

    /*
     * Many handlers guard almost every call, so the unconditional-only main
     * path can be a single step. Fall back to the full-reach path (guard
     * conditions ignored) so the journey still shows the real chain.
     */
    if (mainSteps.length >= 2) {
        return mainSteps;
    }

    const all = workflow.paths.find((path) => path.id === "path:all");
    const allSteps = collect(all?.stepKeys ?? []);

    if (allSteps.length > mainSteps.length) {
        return allSteps;
    }

    const longest = workflow.paths
        .map((path) => collect(path.stepKeys))
        .sort((a, b) => b.length - a.length)[0];

    if (longest && longest.length > mainSteps.length) {
        return longest;
    }

    return mainSteps.length > 0
        ? mainSteps
        : [...workflow.steps].sort((a, b) => a.line - b.line);
}

interface StageGroup {
    category: StageCategory;
    steps: WorkflowStep[];
}

const UTILITY_NAME_RE =
    /^(?:format|cn|clsx|twMerge|classNames|parse|stringify|capitalize|slugify|debounce|throttle|noop|sleep|delay|log|debug|sanitize|escape|unescape|trim|clamp|mergeClassNames|uuid|isEmail|isValid)[A-Z0-9_]?/i;

const MILESTONE_KINDS = new Set<WorkflowStep["kind"]>([
    "ui_event",
    "frontend_route",
    "navigation",
    "route",
    "boundary",
    "database"
]);

function isUtilityStep(step: WorkflowStep): boolean {
    if (step.kind !== "function") {
        return false;
    }
    const clean = step.label
        .replace(/\s*\(await\)\s*$/i, "")
        .replace(/\s*—\s*call path\s*$/i, "")
        .trim();
    const base = clean.split(".").pop() ?? clean;
    return UTILITY_NAME_RE.test(base);
}

function isMilestoneStep(
    step: WorkflowStep,
    entryType: EntryType | undefined,
    pageEntities: Set<string>
): boolean {

    if (isUtilityStep(step)) {
        return false;
    }

    if (MILESTONE_KINDS.has(step.kind)) {
        return true;
    }

    if (
        step.kind === "entry" &&
        (entryType === "ui_event" ||
            entryType === "frontend_route" ||
            entryType === "api_route" ||
            entryType === "route")
    ) {
        return true;
    }

    return Boolean(
        step.entityId &&
            pageEntities.has(step.entityId) &&
            (step.kind === "entry" || step.kind === "function")
    );
}

function dedupeSteps(steps: WorkflowStep[]): WorkflowStep[] {

    const unique: WorkflowStep[] = [];

    for (const step of steps) {
        const previous = unique[unique.length - 1];
        if (previous && stepSentence(previous) === stepSentence(step)) {
            continue;
        }
        unique.push(step);
    }

    return unique;
}

const NOISE_FUNCTION_RE =
    /^(?:click|change|submit|close|open|toggle|press|callback|handler|fn|func|wrapper)$/i;

function isNoiseFunction(step: WorkflowStep): boolean {

    if (step.kind !== "function") {
        return false;
    }

    const clean = step.label
        .replace(/\s*\(await\)\s*$/i, "")
        .replace(/\s*—\s*call path\s*$/i, "")
        .trim();
    const base = clean.split(".").pop() ?? clean;

    return NOISE_FUNCTION_RE.test(base);
}

/**
 * Follow the entry the way a person would trace it: the click or request,
 * the named calls it makes, then the page, server route, or save it reaches.
 * Formatting helpers stay off the map. The path is capped so it stays readable.
 */
function projectSteps(
    steps: WorkflowStep[],
    entryType: EntryType | undefined,
    pageEntities: Set<string>
): WorkflowStep[] {

    const kept = dedupeSteps(
        steps.filter((step) => {
            if (
                step.kind === "terminal" ||
                step.kind === "error" ||
                step.kind === "state"
            ) {
                return false;
            }
            if (isUtilityStep(step) || isNoiseFunction(step)) {
                return false;
            }
            return (
                isMilestoneStep(step, entryType, pageEntities) ||
                step.kind === "function" ||
                step.kind === "entry"
            );
        })
    );

    if (kept.length <= 6) {
        return kept;
    }

    const first = kept[0];
    const last = kept[kept.length - 1];
    const middle = kept.slice(1, -1);
    const preferred = [
        ...middle.filter((step) => MILESTONE_KINDS.has(step.kind)),
        ...middle.filter((step) => !MILESTONE_KINDS.has(step.kind))
    ].slice(0, 4);

    return dedupeSteps([first, ...preferred, last]);
}

function groupSteps(
    steps: WorkflowStep[],
    entryType: EntryType | undefined,
    pageEntities: Set<string>
): StageGroup[] {

    return projectSteps(steps, entryType, pageEntities).map((step) => ({
        category: categoryOf(step, entryType),
        steps: [step]
    }));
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

function journeyRank(journey: Journey): number {

    let score = journey.rankingScore ?? journey.stages.length;
    score += Math.min(journey.stages.length, 6) * 4;

    const blob = `${journey.title} ${journey.pathSentence ?? ""}`.toLowerCase();

    if (
        /\b(log\s*out|sign\s*out|contact us|contact|theme)\b/.test(blob) &&
        journey.stages.length <= 3
    ) {
        score -= 40;
    }

    return score;
}

function journeyFromWorkflow(
    repository: string,
    workflow: Workflow,
    graph: GraphData,
    pageEntities: Set<string>
): Journey {

    const nodeById = new Map(graph.nodes.map((node) => [node.id, node]));
    const groups = groupSteps(
        orderedSteps(workflow),
        workflow.entryType,
        pageEntities
    );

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

    const title = flowTitle(workflow, stages);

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
        pathSentence: stages
            .map((stage) => stage.label)
            .filter(Boolean)
            .join(" → "),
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

interface JourneyLink {
    from: number;
    to: number;
}

/*
 * Longest chain depth over the navigation links. A journey that navigates to
 * another journey's page gets a higher depth, so a merged flow can be ordered
 * page-by-page instead of by workflow id.
 */
function computeChainDepth(size: number, links: JourneyLink[]): number[] {

    const adjacency: number[][] = Array.from({ length: size }, () => []);

    for (const link of links) {
        adjacency[link.from].push(link.to);
    }

    const depth = new Array<number>(size).fill(0);
    const visiting = new Set<number>();

    const visit = (index: number): number => {

        if (visiting.has(index)) {
            return depth[index] ?? 0;
        }

        visiting.add(index);

        let best = 0;

        for (const next of adjacency[index]) {
            best = Math.max(best, visit(next) + 1);
        }

        visiting.delete(index);
        depth[index] = best;

        return best;
    };

    for (let index = 0; index < size; index += 1) {
        visit(index);
    }

    return depth;
}

/*
 * Joins chained page flows into one journey, in the given (chain) order.
 * Stages keep their first-appearance order, and consecutive members are linked
 * with a navigation edge so the flow reads as one continuous path.
 */
function mergeJourneys(members: Journey[]): Journey {

    const stages: JourneyStage[] = [];
    const stageKeyToId = new Map<string, string>();
    const memberRemaps: Map<string, string>[] = [];

    for (const journey of members) {

        const remap = new Map<string, string>();

        for (const stage of journey.stages) {

            const key = primaryEntityOf(stage) ?? `${journey.id}:${stage.id}`;

            let id = stageKeyToId.get(key);

            if (!id) {
                id = `stage:merged:${stages.length}`;
                stageKeyToId.set(key, id);
                stages.push({ ...stage, id });
            }

            remap.set(stage.id, id);
        }

        memberRemaps.push(remap);
    }

    const edgeMap = new Map<string, JourneyEdge>();

    const addEdge = (edge: Omit<JourneyEdge, "id">): void => {

        if (edge.sourceStageId === edge.targetStageId) {
            return;
        }

        const key = `${edge.sourceStageId}|${edge.targetStageId}|${edge.relationshipType}`;

        if (edgeMap.has(key)) {
            return;
        }

        edgeMap.set(key, { ...edge, id: `edge:merged:${edgeMap.size}` });
    };

    for (let index = 0; index < members.length; index += 1) {

        const remap = memberRemaps[index];

        for (const edge of members[index].edges) {

            const source = remap.get(edge.sourceStageId);
            const target = remap.get(edge.targetStageId);

            if (!source || !target) {
                continue;
            }

            addEdge({
                sourceStageId: source,
                targetStageId: target,
                relationshipType: edge.relationshipType,
                condition: edge.condition,
                provenance: edge.provenance
            });
        }
    }

    /* Connect consecutive members: last stage of one page → first of the next. */
    for (let index = 1; index < members.length; index += 1) {

        const previous = members[index - 1];
        const next = members[index];
        const previousRemap = memberRemaps[index - 1];
        const nextRemap = memberRemaps[index];

        const previousLast = previous.stages.length
            ? previousRemap.get(previous.stages[previous.stages.length - 1].id)
            : undefined;
        const nextFirst = next.stages.length
            ? nextRemap.get(next.stages[0].id)
            : undefined;

        if (previousLast && nextFirst) {
            addEdge({
                sourceStageId: previousLast,
                targetStageId: nextFirst,
                relationshipType: "navigation",
                provenance: [
                    {
                        kind: "navigation",
                        label: "continued from the previous page"
                    }
                ]
            });
        }
    }

    const branchMap = new Map<string, JourneyBranch>();

    for (let index = 0; index < members.length; index += 1) {

        const remap = memberRemaps[index];

        for (const branch of members[index].branches) {

            const stageId = remap.get(branch.stageId) ?? branch.stageId;
            const pathStageIds = [
                ...new Set(
                    branch.pathStageIds
                        .map((id) => remap.get(id))
                        .filter((id): id is string => Boolean(id))
                )
            ];

            if (pathStageIds.length === 0) {
                continue;
            }

            branchMap.set(`${branch.label}|${stageId}`, {
                ...branch,
                stageId,
                pathStageIds
            });
        }
    }

    const first = members[0];

    return {
        ...first,
        id: `journey:merged:${first.id.replace(/^journey:/, "")}`,
        description: stages.map((stage) => stage.label).slice(0, 4).join(" → "),
        pathSentence: stages
            .map((stage) => stage.label)
            .filter(Boolean)
            .join(" → "),
        stages,
        edges: [...edgeMap.values()],
        branches: [...branchMap.values()],
        provenance: [
            ...first.provenance,
            {
                kind: "step",
                label: `merged ${members.length} page flows`
            }
        ],
        completeness: members.every(
            (member) => member.completeness === "complete"
        )
            ? "complete"
            : "partial",
        workflowIds: members.flatMap((journey) => journey.workflowIds)
    };
}

/**
 * Builds validated business journeys from the stored graph. The graph is the
 * single source of evidence; invalid stages/edges are dropped by
 * journey-validation, never displayed. Separate page flows are chained only
 * when a real `navigate()` target resolves (through the route table) to a page
 * another flow contains.
 */
export function buildJourneys(
    repository: string,
    graph: GraphData
): Journey[] {

    const workflows = buildWorkflows(repository, graph).sort(
        (a, b) =>
            (b.rankingScore ?? 0) - (a.rankingScore ?? 0) ||
            b.steps.length - a.steps.length
    );
    const nodeIds = new Set(graph.nodes.map((node) => node.id));
    const fileSet = new Set(
        graph.nodes
            .filter((node) => node.type === "File")
            .map((node) => node.filePath)
    );
    const routeTable = buildRouteTable(graph);

    const pageEntities = new Set<string>([
        ...routeTable.byPath.values(),
        ...routeTable.byShape.values()
    ]);

    const base = workflows.map((workflow) =>
        journeyFromWorkflow(repository, workflow, graph, pageEntities)
    );

    /* Where each flow navigates to, resolved to a real page entity. */
    const exits = workflows.map((workflow) => {

        const targets = new Set<string>();

        for (const step of workflow.steps) {

            if (step.kind !== "navigation" || !step.targetPath) {
                continue;
            }

            const entity = resolvePathToEntity(routeTable, step.targetPath);

            if (entity) {
                targets.add(entity);
            }
        }

        return [...targets];
    });

    const owners = new Map<string, number[]>();

    base.forEach((journey, index) => {
        for (const id of entityIdsOf(journey)) {
            owners.set(id, [...(owners.get(id) ?? []), index]);
        }
    });

    const links: JourneyLink[] = [];

    for (let from = 0; from < base.length; from += 1) {
        for (const entity of exits[from]) {
            for (const to of owners.get(entity) ?? []) {
                if (to !== from) {
                    links.push({ from, to });
                }
            }
        }
    }

    const entitySets = base.map(entityIdsOf);
    const parent = base.map((_, index) => index);

    const find = (index: number): number => {
        let current = index;
        while (parent[current] !== current) {
            current = parent[current];
        }
        return current;
    };

    const union = (a: number, b: number): void => {
        const rootA = find(a);
        const rootB = find(b);
        if (rootA !== rootB) {
            parent[rootB] = rootA;
        }
    };

    for (const link of links) {
        union(link.from, link.to);
    }

    /* Legacy fallback: flows sharing two or more entities still merge. */
    for (let a = 0; a < base.length; a += 1) {
        for (let b = a + 1; b < base.length; b += 1) {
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

    const depth = computeChainDepth(base.length, links);
    const groups = new Map<number, number[]>();

    for (let index = 0; index < base.length; index += 1) {
        const root = find(index);
        groups.set(root, [...(groups.get(root) ?? []), index]);
    }

    const merged: Journey[] = [];

    for (const indices of groups.values()) {

        if (indices.length === 1) {
            merged.push(base[indices[0]]);
            continue;
        }

        const ordered = [...indices].sort(
            (a, b) => depth[b] - depth[a] || a - b
        );

        merged.push(mergeJourneys(ordered.map((index) => base[index])));
    }

    const validated: Journey[] = [];

    for (const journey of merged) {
        const result = validateJourney(journey, nodeIds, fileSet);
        if (result.valid) {
            validated.push(result.journey);
        }
    }

    const ranked = validated
        .filter((journey) => journey.stages.length >= 2)
        .sort((a, b) => journeyRank(b) - journeyRank(a) || a.id.localeCompare(b.id))
        .slice(0, 5);

    const titleCount = new Map<string, number>();

    for (const journey of ranked) {
        titleCount.set(journey.title, (titleCount.get(journey.title) ?? 0) + 1);
    }

    return ranked.map((journey) => {
        if ((titleCount.get(journey.title) ?? 0) < 2) {
            return journey;
        }

        const specific = journey.stages[0]?.label;

        return specific && specific !== journey.title
            ? { ...journey, title: specific }
            : journey;
    });
}
