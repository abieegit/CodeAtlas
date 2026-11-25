export type StageCategory =
    | "user_action"
    | "processing"
    | "backend"
    | "data"
    | "decision"
    | "outcome";

export type JourneyCompleteness = "complete" | "partial";

export type JourneyEdgeType =
    | "navigation"
    | "http"
    | "call"
    | "branch"
    | "data";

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
    completeness: JourneyCompleteness;
    confidence: "high" | "medium" | "low";
    entryType?: string;
    rankingScore?: number;
    workflowIds: string[];
    evidenceVersion: "v2" | "v1" | "none";
}
