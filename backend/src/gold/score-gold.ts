import {
    CheckpointGold,
    CheckpointOutcome,
    GoldFile,
    GoldStep,
    GoldWorkflow
} from "./gold.schema";

export interface PredictedStep {
    file: string;
    symbol: string;
    evidenceFailure?: boolean;
    kind?: string;
    label?: string;
    route?: string;
    model?: string;
    navigation?: string;
    external?: string;
}

export interface PredictedFlow {
    id: string;
    main?: boolean;
    entry: {
        file: string;
        symbol?: string;
        route?: string;
    };
    steps: PredictedStep[];
    edges?: Array<{ kind?: string; label?: string }>;
}

export interface FlowScore {
    id: string;
    recall: number;
    precision: number;
    order: number;
    evidenceFailures: number;
    matchedFlow: boolean;
}

export interface GoldReport {
    flows: FlowScore[];
    recall: number;
    precision: number;
    order: number;
    evidenceFailures: number;
}

export function normalisePath(file: string): string {
    return file.replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase();
}

function stepKey(file: string, symbol: string): string {
    return `${normalisePath(file)}::${symbol.trim()}`;
}

function entryKey(file: string, symbol?: string, route?: string): string {
    return `${normalisePath(file)}::${(symbol ?? route ?? "").trim()}`;
}

function lcsLength(left: number[], right: number[]): number {
    const rows = left.length + 1;
    const cols = right.length + 1;
    const dp: number[][] = Array.from({ length: rows }, () =>
        new Array<number>(cols).fill(0)
    );

    for (let i = 1; i < rows; i += 1) {
        for (let j = 1; j < cols; j += 1) {
            dp[i][j] =
                left[i - 1] === right[j - 1]
                    ? dp[i - 1][j - 1] + 1
                    : Math.max(dp[i - 1][j], dp[i][j - 1]);
        }
    }

    return dp[left.length][right.length];
}

function scoreOne(gold: GoldWorkflow, predicted: PredictedFlow | null): FlowScore {
    if (!predicted) {
        return {
            id: gold.id,
            recall: 0,
            precision: 0,
            order: 0,
            evidenceFailures: 0,
            matchedFlow: false
        };
    }

    const used = new Set<number>();
    const pairs: Array<{ goldIndex: number; predictedIndex: number }> = [];

    gold.steps.forEach((goldStep, goldIndex) => {
        const wanted = stepKey(goldStep.file, goldStep.symbol);
        for (let predictedIndex = 0; predictedIndex < predicted.steps.length; predictedIndex += 1) {
            if (used.has(predictedIndex)) {
                continue;
            }
            const candidate = predicted.steps[predictedIndex];
            if (stepKey(candidate.file, candidate.symbol) !== wanted) {
                continue;
            }
            used.add(predictedIndex);
            pairs.push({ goldIndex, predictedIndex });
            break;
        }
    });

    const matched = pairs.length;
    const recall = gold.steps.length === 0 ? 1 : matched / gold.steps.length;
    const precision =
        predicted.steps.length === 0 ? 0 : matched / predicted.steps.length;

    const goldOrder = pairs.map((pair) => pair.goldIndex);
    const predictedOrder = [...pairs]
        .sort((a, b) => a.predictedIndex - b.predictedIndex)
        .map((pair) => pair.goldIndex);
    const order =
        gold.steps.length === 0
            ? 1
            : lcsLength(goldOrder, predictedOrder) / gold.steps.length;

    const evidenceFailures = predicted.steps.filter(
        (step) => step.evidenceFailure === true
    ).length;

    return {
        id: gold.id,
        recall,
        precision,
        order,
        evidenceFailures,
        matchedFlow: true
    };
}

function mean(values: number[]): number {
    if (values.length === 0) {
        return 0;
    }
    return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * Scores predicted flows against an owner-written gold file.
 * A step matches when the normalised path and symbol are equal.
 * Matching is greedy and one-to-one. A gold workflow whose entry
 * is absent scores 0.
 */
export function scoreGold(gold: GoldFile, predicted: PredictedFlow[]): GoldReport {
    const unused = predicted
        .slice()
        .sort((a, b) => a.id.localeCompare(b.id));
    const taken = new Set<string>();

    const flows = gold.workflows.map((workflow) => {
        const wanted = entryKey(
            workflow.entry.file,
            workflow.entry.symbol,
            workflow.entry.route
        );
        const match = unused.find((flow) => {
            if (taken.has(flow.id)) {
                return false;
            }
            return (
                entryKey(flow.entry.file, flow.entry.symbol, flow.entry.route) ===
                wanted
            );
        });
        if (match) {
            taken.add(match.id);
        }
        return scoreOne(workflow, match ?? null);
    });

    return {
        flows,
        recall: mean(flows.map((flow) => flow.recall)),
        precision: mean(flows.map((flow) => flow.precision)),
        order: mean(flows.map((flow) => flow.order)),
        evidenceFailures: mean(flows.map((flow) => flow.evidenceFailures))
    };
}

export function goldStep(file: string, symbol: string, kind = "function"): GoldStep {
    return { kind, file, symbol };
}

export interface CheckpointHit {
    name: string;
    hit: boolean;
    detail: string;
}

export interface CheckpointFlowScore {
    id: string;
    complete: boolean;
    producedFlowId: string | null;
    hits: CheckpointHit[];
    reason: string;
}

export interface CheckpointReport {
    flows: CheckpointFlowScore[];
    flowRecall: number;
    checkpointRecall: number;
    mainPrecision: number;
    mainListed: number;
    mainMatched: number;
}

function normaliseRoute(value: string): string {
    const match = value
        .trim()
        .match(/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(\S+)/i);
    if (!match) {
        return value.trim().toLowerCase();
    }
    let routePath = match[2].split("?")[0].replace(/\/+$/, "") || "/";
    routePath = routePath
        .replace(/\/\d+(?=\/|$)/g, "/:param")
        .replace(/\/:[^/]+/g, "/:param");
    return `${match[1].toUpperCase()} ${routePath}`;
}

function normaliseNavigation(value: string): string {
    let routePath = value.trim().toLowerCase().replace(/^navigate\s+/, "");
    routePath = routePath.split("?")[0].replace(/\/+$/, "") || "/";
    return routePath
        .replace(/\/\d+(?=\/|$)/g, "/:param")
        .replace(/\/:[^/]+/g, "/:param")
        .replace(/\/\*/g, "/:param");
}

function startMatches(flow: PredictedFlow, file: string, symbol?: string): boolean {
    const candidates = [flow.entry, flow.steps[0]].filter(
        (candidate): candidate is { file: string; symbol?: string } =>
            Boolean(candidate?.file)
    );
    return candidates.some((candidate) => {
        if (normalisePath(candidate.file) !== normalisePath(file)) {
            return false;
        }
        if (!symbol) {
            return true;
        }
        return (candidate.symbol ?? "").trim() === symbol.trim();
    });
}

function flowHasRoute(flow: PredictedFlow, route: string): boolean {
    const wanted = normaliseRoute(route);
    const labels = [
        ...flow.steps.flatMap((step) => [step.route, step.label, step.symbol]),
        ...(flow.edges ?? []).map((edge) => edge.label)
    ];
    return labels.some(
        (label) => typeof label === "string" && label.trim() !== "" && normaliseRoute(label) === wanted
    );
}

function flowHasOutcome(flow: PredictedFlow, outcome: CheckpointOutcome): boolean {
    if (outcome.kind === "db") {
        const wanted = outcome.value.trim().toLowerCase();
        return flow.steps.some((step) => {
            if (step.kind !== "database") {
                return false;
            }
            const model = (step.model ?? "").trim().toLowerCase();
            if (model === wanted) {
                return true;
            }
            const blob = `${step.label ?? ""} ${step.symbol}`.toLowerCase();
            return new RegExp(`\\b${wanted.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(blob);
        });
    }

    if (outcome.kind === "navigation") {
        const wanted = normaliseNavigation(outcome.value);
        return flow.steps.some((step) => {
            const value = step.navigation ?? (step.kind === "navigation" ? step.label : undefined);
            return typeof value === "string" && normaliseNavigation(value) === wanted;
        });
    }

    const wanted = outcome.value.trim().toLowerCase();
    return flow.steps.some((step) => {
        const value = (step.external ?? (step.kind === "external" ? step.label : "") ?? "")
            .trim()
            .toLowerCase();
        return value !== "" && (value === wanted || value.includes(wanted));
    });
}

function checkpointList(flow: CheckpointGold["workflows"][number]): Array<{
    name: string;
    hit: (produced: PredictedFlow) => boolean;
    miss: string;
}> {
    const checks: Array<{
        name: string;
        hit: (produced: PredictedFlow) => boolean;
        miss: string;
    }> = [
        {
            name: "start",
            hit: () => true,
            miss: `no produced flow starts in ${flow.start.file}${
                flow.start.symbol ? ` (${flow.start.symbol})` : ""
            }`
        }
    ];

    if (flow.route) {
        const route = flow.route;
        checks.push({
            name: "route",
            hit: (produced) => flowHasRoute(produced, route),
            miss: `route ${route} is not in the produced flow`
        });
    }

    for (const outcome of flow.outcome) {
        checks.push({
            name: `outcome:${outcome.kind}:${outcome.value}`,
            hit: (produced) => flowHasOutcome(produced, outcome),
            miss:
                outcome.kind === "db"
                    ? `no database step touches ${outcome.value}`
                    : `${outcome.kind} ${outcome.value} is not in the produced flow`
        });
    }

    return checks;
}

/**
 * Checkpoint score. A produced flow matches a gold start when its entry
 * or first step is in that file, and the symbol matches when one is given.
 * A database outcome matches when any database step touches that model.
 */
export function scoreCheckpoints(
    gold: CheckpointGold,
    predicted: PredictedFlow[]
): CheckpointReport {
    const unused = predicted.slice().sort((a, b) => a.id.localeCompare(b.id));
    const taken = new Set<string>();

    const flows = gold.workflows.map((workflow) => {
        const checks = checkpointList(workflow);
        const candidates = unused.filter(
            (flow) =>
                !taken.has(flow.id) &&
                startMatches(flow, workflow.start.file, workflow.start.symbol)
        );

        if (candidates.length === 0) {
            const hits = checks.map((check) => ({
                name: check.name,
                hit: false,
                detail: check.miss
            }));
            return {
                id: workflow.id,
                complete: false,
                producedFlowId: null,
                hits,
                reason: checks[0].miss
            };
        }

        const ranked = candidates
            .map((flow) => ({
                flow,
                hitCount: checks.filter((check) => check.hit(flow)).length
            }))
            .sort(
                (a, b) =>
                    b.hitCount - a.hitCount || a.flow.id.localeCompare(b.flow.id)
            );
        const chosen = ranked[0].flow;
        taken.add(chosen.id);

        const hits = checks.map((check) => ({
            name: check.name,
            hit: check.hit(chosen),
            detail: check.hit(chosen) ? "hit" : check.miss
        }));
        const missed = hits.filter((hit) => !hit.hit);
        return {
            id: workflow.id,
            complete: missed.length === 0,
            producedFlowId: chosen.id,
            hits,
            reason: missed.length === 0 ? "all checkpoints hit" : missed.map((hit) => hit.detail).join("; ")
        };
    });

    const checkpointHits = flows.reduce(
        (sum, flow) => sum + flow.hits.filter((hit) => hit.hit).length,
        0
    );
    const checkpointTotal = flows.reduce((sum, flow) => sum + flow.hits.length, 0);
    const main = predicted.filter((flow) => flow.main === true);
    const mainMatched = main.filter((flow) => taken.has(flow.id)).length;

    return {
        flows,
        flowRecall:
            flows.length === 0
                ? 0
                : flows.filter((flow) => flow.complete).length / flows.length,
        checkpointRecall: checkpointTotal === 0 ? 0 : checkpointHits / checkpointTotal,
        mainPrecision: main.length === 0 ? 1 : mainMatched / main.length,
        mainListed: main.length,
        mainMatched
    };
}
