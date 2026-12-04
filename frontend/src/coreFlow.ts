import type {
    Journey,
    Workflow,
    WorkflowPath,
    WorkflowStep,
    WorkflowSummary
} from "./workflow";

/*
 * Build 8.1 — plain-language presentation for Coremation.
 *
 * Everything here is deterministic and derived from existing code evidence
 * (function names, routes, DB calls, navigation targets). Nothing is invented
 * and nothing changes the underlying workflow — this module only decides how
 * to *describe* it to a developer.
 */

export const HONESTY_NOTE =
    "Reconstructed from the repository's code — not a live user recording.";

const VERB_MAP: Record<string, string> = {
    calc: "Calculate",
    calculate: "Calculate",
    compute: "Compute",
    get: "Load",
    fetch: "Load",
    load: "Load",
    read: "Read",
    create: "Create",
    add: "Add",
    insert: "Add",
    update: "Update",
    edit: "Edit",
    save: "Save",
    set: "Update",
    delete: "Delete",
    remove: "Remove",
    verify: "Verify",
    validate: "Validate",
    check: "Check",
    submit: "Submit",
    send: "Send",
    post: "Send",
    login: "Log in",
    signin: "Log in",
    logout: "Log out",
    signout: "Log out",
    register: "Register",
    signup: "Sign up",
    book: "Book",
    pay: "Pay",
    checkout: "Checkout",
    cancel: "Cancel",
    find: "Find",
    search: "Search",
    list: "List"
};

const SUFFIXES = new Set([
    "handler",
    "controller",
    "service",
    "route",
    "routes",
    "api",
    "middleware",
    "util",
    "utils"
]);

function splitWords(raw: string): string[] {
    return raw
        .replace(/[._-]+/g, " ")
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .trim()
        .split(/\s+/)
        .filter(Boolean);
}

/** `submitHandler` → "Submit", `calcPrices` → "Calculate prices". */
export function humanizeName(raw: string): string {

    let words = splitWords(raw.trim());

    if (words.length > 1 && /^(handle|on)$/i.test(words[0])) {
        words = words.slice(1);
    }

    if (words.length > 1) {
        const last = words[words.length - 1].toLowerCase();
        if (SUFFIXES.has(last)) {
            words.pop();
        }
    }

    if (words.length === 0) {
        return raw;
    }

    const verb = VERB_MAP[words[0].toLowerCase()];
    const first = verb ?? words[0];

    words[0] = first.charAt(0).toUpperCase() + first.slice(1);

    return words.join(" ");
}

function cleanPath(value: string): string {

    const withoutQuery = value.split("?")[0].split("#")[0];
    const segments = withoutQuery
        .split("/")
        .filter(Boolean)
        .filter((segment) => !segment.startsWith(":") && !/^\d+$/.test(segment));

    const last = segments[segments.length - 1] ?? "";

    if (last === "") {
        return "the page";
    }

    return splitWords(last).join(" ").toLowerCase();
}

function resourceOf(path: string): string {
    const segments = path
        .split("?")[0]
        .split("/")
        .filter(Boolean)
        .filter((segment) => !segment.startsWith(":") && !/^\d+$/.test(segment));
    return segments[segments.length - 1] ?? "";
}

function singular(word: string): string {
    return word.endsWith("s") ? word.slice(0, -1) : word;
}

function article(word: string): string {
    return /^[aeiou]/i.test(word) ? "an" : "a";
}

const ROUTE_RE = /^(GET|POST|PUT|PATCH|DELETE)\s+(.+)$/i;

function routeSentence(label: string): string {

    const match = ROUTE_RE.exec(label.trim());

    if (!match) {
        return humanizeName(label);
    }

    const method = match[1].toUpperCase();
    const resource = resourceOf(match[2]) || "data";
    const one = singular(resource);

    switch (method) {
        case "GET":
            return `Loads ${resource}`;
        case "POST":
            return `Creates ${article(one)} ${one}`;
        case "PUT":
        case "PATCH":
            return `Updates ${article(one)} ${one}`;
        case "DELETE":
            return `Deletes ${article(one)} ${one}`;
        default:
            return `Calls ${resource}`;
    }
}

function dbSentence(label: string): string {

    const match = /^(\w+)\(([^)]*)\)/.exec(label);
    const method = match?.[1] ?? "";
    const model = match?.[2] && match[2] !== "?" ? match[2] : "";
    const on = model ? ` the ${model}` : "";

    if (["find", "findOne", "findById", "countDocuments", "exists"].includes(method)) {
        return `Checks${on || " the data"}`;
    }
    if (["create", "insertOne", "insertMany", "save"].includes(method)) {
        return `Saves${on || " the data"}`;
    }
    if (
        ["updateOne", "updateMany", "findByIdAndUpdate", "findOneAndUpdate", "replaceOne"].includes(
            method
        )
    ) {
        return `Updates${on || " the data"}`;
    }
    if (["deleteOne", "deleteMany", "findByIdAndDelete", "findOneAndDelete"].includes(method)) {
        return `Deletes${on || " the data"}`;
    }

    return "Saves the data";
}

function navSentence(label: string): string {
    const target = label.replace(/^navigate\s*/i, "").trim();
    return target === "" || target === "(dynamic)"
        ? "Goes to the next page"
        : `Opens ${cleanPath(target)}`;
}

function stateSentence(label: string): string {
    const name = label.replace(/^(state|set)\s+/i, "").trim();
    return name === "" ? "Updates the screen" : `Updates ${name}`;
}

/** One plain sentence for a step — never a technical badge. */
export function stepSentence(step: WorkflowStep): string {

    switch (step.kind) {
        case "route":
            return routeSentence(step.label);
        case "database":
            return dbSentence(step.label);
        case "navigation":
            return navSentence(step.label);
        case "state":
            return stateSentence(step.label);
        case "terminal":
            return "Finishes";
        case "error":
            return "Something fails";
        case "boundary":
            return "Crosses into the server";
        case "ui_event":
            return humanizeName(step.label);
        case "frontend_route":
            return `Opens ${cleanPath(step.label)}`;
        case "entry":
        case "function":
        default:
            return humanizeName(
                step.label.replace(/\s*\(await\)\s*$/i, "").replace(/\s*—\s*call path\s*$/i, "")
            );
    }
}

/** A short, plain title for one discovered journey. */
export function summaryTitle(summary: WorkflowSummary): string {

    if (summary.entryType === "frontend_route") {
        return `Opens ${cleanPath(summary.entryLabel)}`;
    }

    if (
        summary.entryType === "api_route" ||
        ROUTE_RE.test(summary.entryLabel)
    ) {
        return routeSentence(summary.entryLabel);
    }

    return humanizeName(summary.entryLabel || summary.title);
}

/** A business journey is something a user actually does. */
export function isBusinessSummary(summary: WorkflowSummary): boolean {
    return (
        summary.entryType === "ui_event" ||
        summary.entryType === "frontend_route" ||
        summary.entryType === "api_route" ||
        summary.hasHttpBoundary === true ||
        summary.hasDatabaseOperation === true
    );
}

function byScore(a: WorkflowSummary, b: WorkflowSummary): number {
    return (b.rankingScore ?? b.stepCount) - (a.rankingScore ?? a.stepCount);
}

export interface JourneyGroups {
    primary: WorkflowSummary[];
    technical: WorkflowSummary[];
}

/**
 * Splits discovered workflows into the 3–5 meaningful business journeys and
 * the remaining technical call paths. Dedupes by plain title.
 */
export function groupJourneys(summaries: WorkflowSummary[]): JourneyGroups {

    const business = summaries.filter(isBusinessSummary);
    const technical = summaries.filter((entry) => !isBusinessSummary(entry));

    const primary: WorkflowSummary[] = [];
    const seen = new Set<string>();

    for (const summary of [...business].sort(byScore)) {
        const title = summaryTitle(summary);
        if (seen.has(title)) {
            continue;
        }
        seen.add(title);
        primary.push(summary);
        if (primary.length >= 5) {
            break;
        }
    }

    return { primary, technical: [...technical].sort(byScore) };
}

/** Plain label for a branch / outcome path. */
export function pathLabel(path: WorkflowPath): string {

    if (path.kind === "error") {
        return "If it fails";
    }
    if (path.id === "path:return") {
        return "When it finishes";
    }
    if (path.condition && path.condition !== "") {
        return `If ${path.condition}`;
    }
    if (path.kind === "branch") {
        return "Other path";
    }
    if (path.id === "path:all") {
        return "All steps";
    }
    return "Main journey";
}

/** Title + one-line summary for the selected journey. */
export function journeyHeadline(workflow: Workflow): {
    title: string;
    summary: string;
} {

    const routeStep = workflow.steps.find((step) => step.kind === "route");
    const firstStep =
        workflow.steps.find((step) => step.key === workflow.entryKey) ??
        workflow.steps[0];

    let title: string;

    if (routeStep) {
        title = routeSentence(routeStep.label);
    } else if (firstStep) {
        title = humanizeName(
            firstStep.label.replace(/\s*—\s*call path\s*$/i, "")
        );
    } else {
        title = humanizeName(workflow.title);
    }

    const summary = workflow.steps
        .map(stepSentence)
        .filter((sentence) => sentence !== "Finishes")
        .slice(0, 4)
        .join(" → ");

    return { title, summary };
}

/* -------------------------------------------------------------------------
 * Build 8.2 — concept-map layout for journeys
 * ---------------------------------------------------------------------- */

export interface JourneyNode {
    key: string;
    x: number;
    y: number;
    width: number;
    height: number;
    layer: number;
}

const JOURNEY_WIDTH = 208;
const JOURNEY_HEIGHT = 88;
const JOURNEY_GAP_X = 288;
const JOURNEY_GAP_Y = 120;
const JOURNEY_MARGIN = 36;

export interface JourneyLayout {
    positions: Map<string, JourneyNode>;
    width: number;
    height: number;
    order: string[];
}

/** Layered left-to-right layout of a journey's stages (branches share a column). */
export function layoutJourney(journey: Journey): JourneyLayout {

    const ids = new Set(journey.stages.map((stage) => stage.id));
    const outgoing = new Map<string, string[]>();
    const incoming = new Set<string>();

    for (const edge of journey.edges) {
        if (!ids.has(edge.sourceStageId) || !ids.has(edge.targetStageId)) {
            continue;
        }
        outgoing.set(edge.sourceStageId, [
            ...(outgoing.get(edge.sourceStageId) ?? []),
            edge.targetStageId
        ]);
        incoming.add(edge.targetStageId);
    }

    const roots = journey.stages
        .filter((stage) => !incoming.has(stage.id))
        .map((stage) => stage.id);

    const layerOf = new Map<string, number>();
    const queue: string[] = [];

    for (const root of roots.length > 0 ? roots : journey.stages.slice(0, 1).map((s) => s.id)) {
        layerOf.set(root, 0);
        queue.push(root);
    }

    let guard = 0;

    while (queue.length > 0 && guard < 2000) {

        guard += 1;
        const id = queue.shift() as string;
        const depth = layerOf.get(id) ?? 0;

        for (const target of outgoing.get(id) ?? []) {
            const next = depth + 1;
            const known = layerOf.get(target);
            if (known === undefined || next > known) {
                layerOf.set(target, next);
                queue.push(target);
            }
        }
    }

    for (const stage of journey.stages) {
        if (!layerOf.has(stage.id)) {
            layerOf.set(stage.id, 0);
        }
    }

    const rows = new Map<number, number>();
    const positions = new Map<string, JourneyNode>();

    const ordered = [...journey.stages].sort((a, b) => {
        const layerA = layerOf.get(a.id) ?? 0;
        const layerB = layerOf.get(b.id) ?? 0;
        if (layerA !== layerB) {
            return layerA - layerB;
        }
        return a.id.localeCompare(b.id);
    });

    for (const stage of ordered) {

        const layer = layerOf.get(stage.id) ?? 0;
        const row = rows.get(layer) ?? 0;
        rows.set(layer, row + 1);

        positions.set(stage.id, {
            key: stage.id,
            layer,
            x: JOURNEY_MARGIN + layer * JOURNEY_GAP_X,
            y: JOURNEY_MARGIN + row * JOURNEY_GAP_Y,
            width: JOURNEY_WIDTH,
            height: JOURNEY_HEIGHT
        });
    }

    let maxLayer = 0;
    let maxRow = 0;

    for (const position of positions.values()) {
        maxLayer = Math.max(maxLayer, position.layer);
        maxRow = Math.max(maxRow, (position.y - JOURNEY_MARGIN) / JOURNEY_GAP_Y);
    }

    return {
        positions,
        order: ordered.map((stage) => stage.id),
        width: JOURNEY_MARGIN * 2 + (maxLayer + 1) * JOURNEY_GAP_X,
        height: JOURNEY_MARGIN * 2 + (maxRow + 1) * JOURNEY_GAP_Y
    };
}

const CATEGORY_LABELS: Record<string, string> = {
    user_action: "User action",
    processing: "Processing",
    backend: "Server",
    data: "Data",
    decision: "Decision",
    outcome: "Outcome"
};

export function categoryLabel(category: string): string {
    return CATEGORY_LABELS[category] ?? "Step";
}
