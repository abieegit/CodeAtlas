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
    /** Build 08 — why no reliable workflow was reconstructed. */
    reason?: string;
}
