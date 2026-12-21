import {
    Confidence,
    EntryType,
    Workflow
} from "./workflow.types";

/*
 * Build 08 — deterministic workflow ranking, confidence and evidence
 * validation. No machine learning; every number below is a fixed weight so
 * the same graph always yields the same order.
 */

const ENTRY_WEIGHT: Record<EntryType, number> = {
    ui_event: 40,
    frontend_route: 32,
    api_route: 28,
    route: 26,
    exported_callable: 8
};

function hasEdge(workflow: Workflow, kind: string): boolean {
    return workflow.edges.some((edge) => edge.kind === kind);
}

/**
 * Higher = more likely to be a meaningful business workflow. Rewards
 * user-facing entry points, HTTP boundaries, database/state evidence and
 * resolved steps; penalises unresolved/ambiguous steps and truncation.
 */
export function scoreWorkflow(workflow: Workflow): number {

    const entry = workflow.entryType ?? "exported_callable";
    let score = ENTRY_WEIGHT[entry] ?? 8;

    if (hasEdge(workflow, "http")) {
        score += 18;
    }

    const databaseSteps = workflow.steps.filter(
        (step) => step.kind === "database"
    ).length;
    if (databaseSteps > 0) {
        score += Math.min(20, 10 + databaseSteps * 3);
    }

    const stateSteps = workflow.steps.filter(
        (step) => step.kind === "state"
    ).length;
    if (stateSteps > 0) {
        score += Math.min(10, stateSteps * 2);
    }

    if (
        workflow.steps.some(
            (step) =>
                step.kind === "ui_event" || step.kind === "frontend_route"
        )
    ) {
        score += 8;
    }

    const total = Math.max(1, workflow.steps.length);
    const resolved = workflow.steps.filter(
        (step) => step.evidence === "resolved"
    ).length;
    const uncertain = total - resolved;

    score += Math.round((resolved / total) * 20);
    score -= Math.min(20, uncertain * 3);

    if (workflow.provenance.truncated) {
        score -= 6;
    }

    /*
     * A path that crosses layers (screen → server → saved data) is a core
     * user flow. A helper that only calls other helpers is not.
     */
    let layers = 0;

    if (entry === "ui_event" || entry === "frontend_route") {
        layers += 1;
    }

    if (
        hasEdge(workflow, "http") ||
        workflow.steps.some(
            (step) => step.kind === "route" || step.kind === "boundary"
        )
    ) {
        layers += 1;
    }

    if (workflow.steps.some((step) => step.kind === "database")) {
        layers += 1;
    }

    if (workflow.steps.some((step) => step.kind === "navigation")) {
        layers += 1;
    }

    score += layers * 14;

    if (entry === "exported_callable" && layers < 2) {
        score -= 30;
    }

    /*
     * A click that only leaves the screen (log out, contact, theme) is not
     * a core workflow. Real request paths keep their score.
     */
    const blob = `${workflow.title} ${workflow.steps
        .map((step) => step.label)
        .join(" ")}`.toLowerCase();

    if (
        layers < 3 &&
        /\b(log\s*out|sign\s*out|contact|theme|toggle theme|navbar|sidebar)\b/.test(
            blob
        )
    ) {
        score -= 45;
    }

    return Math.max(0, score);
}

/** Confidence is derived from evidence completeness, never from the model. */
export function confidenceOf(workflow: Workflow): Confidence {

    const total = Math.max(1, workflow.steps.length);
    const uncertain = workflow.steps.filter(
        (step) => step.evidence !== "resolved"
    ).length;
    const ratio = uncertain / total;

    const hasBusinessEvidence = workflow.steps.some(
        (step) =>
            step.kind === "database" ||
            step.kind === "state" ||
            step.kind === "ui_event" ||
            step.kind === "frontend_route" ||
            step.kind === "route"
    );

    if (!workflow.provenance.truncated && uncertain === 0 && hasBusinessEvidence) {
        return "high";
    }

    return ratio <= 0.34 ? "medium" : "low";
}

export interface WorkflowValidation {
    workflow: Workflow;
    valid: boolean;
    droppedSteps: number;
}

/**
 * Drops steps that cannot be backed by the analysed graph (unknown entity,
 * invalid source line) and any edge/path that referenced them. Steps with no
 * entityId (UI events, evidence markers) are kept. Never invents anything.
 */
export function validateWorkflow(
    workflow: Workflow,
    nodeIds: Set<string>
): WorkflowValidation {

    let droppedSteps = 0;
    const validKeys = new Set<string>();

    const steps = workflow.steps.filter((step) => {

        if (step.entityId && !nodeIds.has(step.entityId)) {
            droppedSteps += 1;
            return false;
        }

        if (!Number.isFinite(step.line) || step.line < 0) {
            droppedSteps += 1;
            return false;
        }

        validKeys.add(step.key);
        return true;
    });

    const edges = workflow.edges.filter(
        (edge) => validKeys.has(edge.from) && validKeys.has(edge.to)
    );

    const paths = workflow.paths
        .map((path) => ({
            ...path,
            stepKeys: path.stepKeys.filter((key) => validKeys.has(key))
        }))
        .filter((path) => path.stepKeys.length > 0);

    const entryKey = validKeys.has(workflow.entryKey)
        ? workflow.entryKey
        : steps[0]?.key ?? workflow.entryKey;

    return {
        workflow: { ...workflow, steps, edges, paths, entryKey },
        valid: steps.length > 0,
        droppedSteps
    };
}

/**
 * Assigns a score + confidence to each workflow and returns them ordered.
 * The order is stable: score first, then size, then id.
 */
export function rankWorkflows(workflows: Workflow[]): Workflow[] {

    const scored = workflows.map((workflow) => ({
        ...workflow,
        rankingScore: scoreWorkflow(workflow),
        confidence: confidenceOf(workflow)
    }));

    return scored.sort((a, b) => {
        const byScore = (b.rankingScore ?? 0) - (a.rankingScore ?? 0);
        if (byScore !== 0) {
            return byScore;
        }
        const bySize = b.steps.length - a.steps.length;
        if (bySize !== 0) {
            return bySize;
        }
        return a.id.localeCompare(b.id);
    });
}
