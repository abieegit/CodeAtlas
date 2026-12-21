import { PredictedFlow, PredictedStep } from "../gold/score-gold";
import { Workflow, WorkflowStep } from "../services/workflow/workflow.types";

const ROUTE_LABEL = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+\//i;

function symbolOf(step: WorkflowStep): string {
    if (step.entityId) {
        const parts = step.entityId.split(":");
        const name = parts[parts.length - 1];
        if (name) {
            return name;
        }
    }
    return step.label;
}

function routeOf(step: WorkflowStep): string | undefined {
    const label = step.label.trim();
    if (ROUTE_LABEL.test(label)) {
        return label;
    }
    return undefined;
}

function modelOf(step: WorkflowStep): string | undefined {
    if (step.kind !== "database") {
        return undefined;
    }
    const match = step.label.match(/\(([^)]+)\)/);
    if (!match || match[1] === "?") {
        return undefined;
    }
    return match[1];
}

function navigationOf(step: WorkflowStep): string | undefined {
    if (step.kind !== "navigation") {
        return undefined;
    }
    return step.targetPath || step.label.replace(/^navigate\s+/, "").trim();
}

function projectStep(step: WorkflowStep): PredictedStep {
    const symbol = symbolOf(step);
    return {
        file: step.filePath,
        symbol,
        kind: step.kind,
        label: step.label,
        route: routeOf(step),
        model: modelOf(step),
        navigation: navigationOf(step),
        evidenceFailure:
            step.evidence !== "resolved" ||
            step.filePath.trim() === "" ||
            symbol.trim() === ""
    };
}

export function projectWorkflows(workflows: Workflow[]): PredictedFlow[] {
    return workflows
        .map((workflow) => {
            const entryStep = workflow.steps[0];
            const symbol = entryStep ? symbolOf(entryStep) : "";
            const steps = workflow.steps.map(projectStep);
            return {
                id: workflow.id,
                main: false,
                entry: {
                    file: entryStep?.filePath ?? "",
                    symbol: symbol || undefined,
                    route: entryStep ? routeOf(entryStep) : undefined
                },
                steps,
                edges: workflow.edges.map((edge) => ({ kind: edge.kind }))
            };
        })
        .sort((a, b) => a.id.localeCompare(b.id));
}
