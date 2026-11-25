import { BranchKind } from "../../models/graph.types";

export type WorkflowStepKind =
    | "entry"
    | "function"
    | "route"
    | "terminal"
    | "error"
    | "boundary"
    /* Build 08 */
    | "ui_event"
    | "frontend_route"
    | "database"
    | "state"
    | "navigation";

export type WorkflowEdgeKind =
    | "call"
    | "http"
    | "branch"
    | "return"
    | "throw"
    | "unresolved"
    /* Build 08 */
    | "db"
    | "state"
    | "navigation";

export type WorkflowPathKind = "main" | "branch" | "error";

export type EvidenceState = "resolved" | "ambiguous" | "unresolved";

/** How a workflow started (Build 08). */
export type EntryType =
    | "ui_event"
    | "frontend_route"
    | "api_route"
    | "exported_callable"
    | "route";

export type Confidence = "high" | "medium" | "low";

export interface TruncationInfo {
    truncated: boolean;
    reasons: string[];
}

export type RefinementState =
    | "not-requested"
    | "applied"
    | "unavailable"
    | "rejected";

export interface WorkflowStep {
    /** Unique inside one workflow. */
    key: string;
    label: string;
    kind: WorkflowStepKind;
    /** Graph node id when the step is backed by a real entity. */
    entityId: string | null;
    filePath: string;
    line: number;
    column?: number;
    /** End line when the step is backed by an entity (Build 08). */
    endLine?: number;
    branch?: BranchKind;
    condition?: string;
    awaited?: boolean;
    /** Source order within the caller. NOT proven runtime order. */
    sequence?: number;
    /** Static target path for a navigation step (Build 8.3). */
    targetPath?: string;
    evidence: EvidenceState;
    /** Only ever set after validation of a model response. */
    aiLabel?: string;
}

export interface WorkflowEdge {
    from: string;
    to: string;
    kind: WorkflowEdgeKind;
    condition?: string;
    evidence: EvidenceState;
}

export interface WorkflowPath {
    id: string;
    label: string;
    kind: WorkflowPathKind;
    condition?: string;
    stepKeys: string[];
}

export interface WorkflowProvenance {
    graphFingerprint: string;
    /**
     * `v2` = Build 08 evidence (UI events, DB, state, navigation);
     * `v1` = Build 05 workflow evidence only; `none` = predates Build 05.
     */
    evidenceVersion: "v2" | "v1" | "none";
    resolvedCalls: number;
    unresolvedCalls: number;
    /** Recursive call sites in the repository (evidence only, not edges). */
    selfCalls: number;
    httpBoundaries: number;
    branchPoints: number;
    truncated: boolean;
    maxDepth: number;
    maxSteps: number;
    /** Build 08 — explicit truncation detail (never silent). */
    truncation?: TruncationInfo;
    /** Build 08 — false when anything was cut or dropped. */
    complete?: boolean;
}

export interface WorkflowRefinement {
    state: RefinementState;
    model?: string;
    generatedAt?: string;
    /** Always shown so a reader knows which parts are AI wording. */
    note?: string;

    /**
     * AI wording only. The deterministic `title`, `description` and step
     * `label` fields are never overwritten, so a reader can always compare
     * the source-derived text with the refined wording.
     */
    title?: string;
    description?: string;
    stepLabels?: Record<string, string>;
    pathLabels?: Record<string, string>;

    /** Counts that make rejected model output visible instead of silent. */
    rejected?: { stepKeys: number; pathIds: number; fields: number };
}

export interface Workflow {
    id: string;
    repository: string;
    title: string;
    description: string;
    entryKey: string;
    steps: WorkflowStep[];
    edges: WorkflowEdge[];
    paths: WorkflowPath[];
    provenance: WorkflowProvenance;
    refinement: WorkflowRefinement;
    /* Build 08 — optional so pre-Build-08 consumers stay valid. */
    entryType?: EntryType;
    rankingScore?: number;
    confidence?: Confidence;
    complete?: boolean;
    truncation?: TruncationInfo;
}

export interface WorkflowSummary {
    id: string;
    title: string;
    entryLabel: string;
    stepCount: number;
    pathCount: number;
    hasHttpBoundary: boolean;
    branchCount: number;
    unresolvedCount: number;
    evidenceVersion: "v2" | "v1" | "none";
    /* Build 08 */
    entryType?: EntryType;
    confidence?: Confidence;
    rankingScore?: number;
    hasDatabaseOperation?: boolean;
    truncated?: boolean;
}
