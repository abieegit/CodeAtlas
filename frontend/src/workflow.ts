import type { BranchKind } from "./types";

/* Mirrors backend/src/services/workflow/workflow.types.ts. */

export type WorkflowStepKind =
    | "entry"
    | "function"
    | "route"
    | "terminal"
    | "error"
    | "boundary"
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
    | "db"
    | "state"
    | "navigation";

export type WorkflowPathKind = "main" | "branch" | "error";
export type EvidenceState = "resolved" | "ambiguous" | "unresolved";
export type RefinementState =
    | "not-requested"
    | "applied"
    | "unavailable"
    | "rejected";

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

export interface WorkflowStep {
    key: string;
    label: string;
    kind: WorkflowStepKind;
    entityId: string | null;
    filePath: string;
    line: number;
    column?: number;
    endLine?: number;
    branch?: BranchKind;
    condition?: string;
    awaited?: boolean;
    sequence?: number;
    targetPath?: string;
    evidence: EvidenceState;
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
    evidenceVersion: "v2" | "v1" | "none";
    resolvedCalls: number;
    unresolvedCalls: number;
    selfCalls: number;
    httpBoundaries: number;
    branchPoints: number;
    truncated: boolean;
    maxDepth: number;
    maxSteps: number;
    truncation?: TruncationInfo;
    complete?: boolean;
}

export interface WorkflowRefinement {
    state: RefinementState;
    model?: string;
    generatedAt?: string;
    note?: string;
    title?: string;
    description?: string;
    stepLabels?: Record<string, string>;
    pathLabels?: Record<string, string>;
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
    entryType?: EntryType;
    confidence?: Confidence;
    rankingScore?: number;
    hasDatabaseOperation?: boolean;
    truncated?: boolean;
}

export interface WorkflowListResponse {
    repository: string;
    evidenceVersion: "v2" | "v1" | "none";
    count: number;
    workflows: WorkflowSummary[];
    note?: string;
    reason?: string;
}

/* -------------------------------------------------------------------------
 * Build 8.2 — business journeys (mirrors backend journey.types.ts)
 * ---------------------------------------------------------------------- */

export type StageCategory =
    | "user_action"
    | "processing"
    | "backend"
    | "data"
    | "decision"
    | "outcome";

export interface JourneyEvidenceRef {
    kind:
        | "entity"
        | "route"
        | "request"
        | "database"
        | "navigation"
        | "state"
        | "step";
    id?: string | null;
    filePath?: string;
    line?: number;
    label?: string;
}

export interface JourneySourceReference {
    filePath: string;
    startLine: number;
    endLine: number;
}

export interface JourneyStage {
    id: string;
    label: string;
    description: string;
    category: StageCategory;
    evidenceRefs: JourneyEvidenceRef[];
    sourceReferences: JourneySourceReference[];
}

export type JourneyEdgeType = "navigation" | "http" | "call" | "branch" | "data";

export interface JourneyEdge {
    id: string;
    sourceStageId: string;
    targetStageId: string;
    relationshipType: JourneyEdgeType;
    condition?: string;
    provenance: JourneyEvidenceRef[];
}

export interface JourneyBranch {
    id: string;
    stageId: string;
    label: string;
    condition?: string;
    pathStageIds: string[];
    evidenceRefs: JourneyEvidenceRef[];
}

export interface Journey {
    id: string;
    repository: string;
    title: string;
    description: string;
    /** The whole flow in plain language, stage by stage (Build 8.3). */
    pathSentence?: string;
    stages: JourneyStage[];
    edges: JourneyEdge[];
    branches: JourneyBranch[];
    provenance: JourneyEvidenceRef[];
    completeness: "complete" | "partial";
    confidence: "high" | "medium" | "low";
    entryType?: string;
    rankingScore?: number;
    workflowIds: string[];
    evidenceVersion: "v2" | "v1" | "none";
}

export interface JourneyListResponse {
    repository: string;
    repositoryId?: string;
    evidenceVersion: "v2" | "v1" | "none";
    count: number;
    journeys: Journey[];
}
