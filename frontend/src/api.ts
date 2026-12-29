import type { GraphData } from "./types";
import type {
    Journey,
    JourneyListResponse,
    Workflow,
    WorkflowListResponse
} from "./workflow";
import { supabase } from "./lib/supabase";

/**
 * Resolves the API base URL (Build 9.1.2).
 *
 * In development the Vite proxy forwards "/api" to localhost:5000, so the
 * relative default is kept. In production the frontend and API are deployed
 * separately, so VITE_API_URL supplies the API origin. No production domain is
 * hardcoded, and a trailing slash is tolerated.
 */
export function resolveApiBase(configured?: string): string {
    const value = (configured ?? "").trim();
    if (value === "") {
        return "/api";
    }
    return `${value.replace(/\/+$/, "")}/api`;
}

const BASE = resolveApiBase(import.meta.env.VITE_API_URL);

/**
 * Builds the Authorization header from the current Supabase session (Build 06).
 * The backend verifies this token; the frontend never decides authorization.
 */
async function authorizationHeaders(): Promise<Record<string, string>> {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
}

export interface EnqueueResponse {
    repositoryId: string;
    repositoryName: string;
    jobId: string;
    status: string;
}

export interface AnalysisJob {
    id: string;
    repositoryId: string;
    status: "pending" | "processing" | "completed" | "failed";
    progress: number;
    stage: string;
    errorMessage: string | null;
    attemptCount: number;
    maxAttempts: number;
    createdAt: string;
    startedAt: string | null;
    completedAt: string | null;
    stageDetail?: string | null;
    stageLog?: Array<{ stage: string; startedAt: string; endedAt: string }>;
}

export interface RepositorySummary {
    id: string;
    name: string;
    status: string;
    graphPersisted: boolean;
    nodeCount: number;
    relationshipCount: number;
    createdAt: string;
    updatedAt: string;
}

/**
 * Uploads a ZIP and queues it for asynchronous analysis (Build 07). Returns
 * immediately with the repository + job ids; the graph is not ready yet.
 */
export async function analyzeArchive(
    file: File
): Promise<EnqueueResponse> {

    const form = new FormData();
    form.append("file", file);

    const response = await fetch(
        `${BASE}/repositories/analyze`,
        {
            method: "POST",
            headers: await authorizationHeaders(),
            body: form
        }
    );

    if (!response.ok) {
        const message = await response
            .json()
            .then((body) => body.error)
            .catch(() => response.statusText);

        throw new Error(message ?? "Upload failed");
    }

    return response.json();
}

/** One analysis job's status (ownership enforced server-side). */
export async function fetchJob(jobId: string): Promise<AnalysisJob> {

    const response = await fetch(
        `${BASE}/jobs/${encodeURIComponent(jobId)}`,
        { headers: await authorizationHeaders() }
    );

    if (!response.ok) {
        throw new Error(await readError(response, "Could not load the job"));
    }

    return response.json();
}

/** The signed-in user's jobs, newest first. */
export async function listJobs(limit = 20): Promise<AnalysisJob[]> {

    const response = await fetch(`${BASE}/jobs?limit=${limit}`, {
        headers: await authorizationHeaders()
    });

    if (!response.ok) {
        throw new Error(await readError(response, "Could not load your jobs"));
    }

    const body = await response.json();

    return body.jobs ?? [];
}

/** Re-queues a failed job the user owns (only when retries remain). */
export async function retryJob(jobId: string): Promise<AnalysisJob> {

    const response = await fetch(
        `${BASE}/jobs/${encodeURIComponent(jobId)}/retry`,
        { method: "POST", headers: await authorizationHeaders() }
    );

    if (!response.ok) {
        throw new Error(await readError(response, "Could not retry the job"));
    }

    return response.json();
}

export async function loadGraph(
    repository?: string
): Promise<GraphData> {

    const query = repository
        ? `?repository=${encodeURIComponent(repository)}`
        : "";

    const response = await fetch(`${BASE}/graph${query}`, {
        headers: await authorizationHeaders()
    });

    if (!response.ok) {
        throw new Error("Failed to load graph");
    }

    return response.json();
}

export async function listRepositories(): Promise<RepositorySummary[]> {

    const response = await fetch(`${BASE}/repositories`, {
        headers: await authorizationHeaders()
    });

    if (!response.ok) {
        throw new Error("Failed to load repositories");
    }

    const body = await response.json();

    return body.repositories ?? [];
}

export interface AnalysisFactor {
    title: string;
    detail: string;
    severity: "low" | "medium" | "high";
}

export interface AnalysisReport {
    repository: string;
    summary: string;
    scalability: {
        score: number;
        verdict: string;
        factors: AnalysisFactor[];
    };
    sustainability: {
        score: number;
        verdict: string;
        factors: AnalysisFactor[];
    };
    strengths: string[];
    risks: AnalysisFactor[];
    recommendations: string[];
    limitations: string[];
    model: string;
    generatedAt: string;
}

/**
 * Scalability & sustainability report for one stored repository,
 * generated server-side through the configured OpenAI-compatible
 * LLM API.
 */
export async function fetchAnalysisReport(
    repository: string
): Promise<AnalysisReport> {

    const response = await fetch(
        `${BASE}/analysis?repository=${encodeURIComponent(repository)}`,
        { headers: await authorizationHeaders() }
    );

    if (!response.ok) {
        const message = await response
            .json()
            .then((body) => body.error)
            .catch(() => response.statusText);

        throw new Error(message ?? "Failed to generate the analysis report");
    }

    return response.json();
}

const summaryCache = new Map<string, string>();

/**
 * One-line core-purpose summary for a Function node. Results are cached
 * per repository+node so re-selecting a node never re-bills the API.
 */
export async function fetchFunctionSummary(
    repository: string,
    nodeId: string
): Promise<string> {

    const cacheKey = `${repository}:${nodeId}`;

    const cached = summaryCache.get(cacheKey);

    if (cached !== undefined) {
        return cached;
    }

    const response = await fetch(
        `${BASE}/analysis/function?repository=` +
            `${encodeURIComponent(repository)}&nodeId=` +
            `${encodeURIComponent(nodeId)}`,
        { headers: await authorizationHeaders() }
    );

    if (!response.ok) {
        const message = await response
            .json()
            .then((body) => body.error)
            .catch(() => response.statusText);

        throw new Error(message ?? "Failed to summarise the function");
    }

    const body = await response.json();

    const summary: string = body.summary ?? "";

    summaryCache.set(cacheKey, summary);

    return summary;
}

/* ---------------------------------------------------------------------
 * Coremation (Build 05) — workflows are derived deterministically by the
 * backend; refinement is an explicit, separate user action.
 * ------------------------------------------------------------------ */

const workflowCache = new Map<string, WorkflowListResponse>();
const refinementCache = new Map<string, Workflow>();

async function readError(
    response: Response,
    fallback: string
): Promise<string> {
    return response
        .json()
        .then((body) => body.error ?? fallback)
        .catch(() => response.statusText || fallback);
}

export async function fetchWorkflows(
    repository: string
): Promise<WorkflowListResponse> {

    const cacheKey = `${repository}:list`;

    const cached = workflowCache.get(cacheKey);

    if (cached) {
        return cached;
    }

    const response = await fetch(
        `${BASE}/workflows?repository=${encodeURIComponent(repository)}`,
        { headers: await authorizationHeaders() }
    );

    if (!response.ok) {
        throw new Error(await readError(response, "Could not load workflows"));
    }

    const body = (await response.json()) as WorkflowListResponse;

    workflowCache.set(cacheKey, body);

    return body;
}

export async function fetchWorkflow(
    repository: string,
    workflowId: string
): Promise<Workflow> {

    const response = await fetch(
        `${BASE}/workflows/${encodeURIComponent(workflowId)}` +
            `?repository=${encodeURIComponent(repository)}`,
        { headers: await authorizationHeaders() }
    );

    if (!response.ok) {
        throw new Error(await readError(response, "Could not load this workflow"));
    }

    return (await response.json()) as Workflow;
}

/**
 * Requests AI wording for one workflow. Cached per repository + workflow +
 * fingerprint so switching tabs never re-bills the provider.
 */
export async function refineWorkflow(
    repository: string,
    workflow: Workflow
): Promise<Workflow> {

    const cacheKey = [
        repository,
        workflow.id,
        workflow.provenance.graphFingerprint
    ].join("|");

    const cached = refinementCache.get(cacheKey);

    if (cached) {
        return cached;
    }

    const response = await fetch(
        `${BASE}/workflows/${encodeURIComponent(workflow.id)}/refine` +
            `?repository=${encodeURIComponent(repository)}`,
        {
            method: "POST",
            headers: await authorizationHeaders()
        }
    );

    if (!response.ok) {
        throw new Error(await readError(response, "Refinement failed"));
    }

    const refined = (await response.json()) as Workflow;

    refinementCache.set(cacheKey, refined);

    return refined;
}

/** Clears cached workflow lists and refinements (after a new analysis). */
export function clearWorkflowCaches(): void {
    workflowCache.clear();
    refinementCache.clear();
}

/* ---------------------------------------------------------------------
 * Build 08 — source navigation + AI explanation
 * ------------------------------------------------------------------ */

export interface SourceSlice {
    path: string;
    startLine: number;
    endLine: number;
    lines: string[];
}

/** Reads a bounded slice of a source file from the repository archive. */
export async function fetchSource(
    repositoryId: string,
    filePath: string,
    startLine: number,
    endLine: number
): Promise<SourceSlice> {

    const query = new URLSearchParams({
        path: filePath,
        start: String(startLine),
        end: String(endLine)
    });

    const response = await fetch(
        `${BASE}/repositories/${encodeURIComponent(repositoryId)}/source?${query.toString()}`,
        { headers: await authorizationHeaders() }
    );

    if (!response.ok) {
        throw new Error(await readError(response, "Could not load the source file"));
    }

    return response.json();
}

export interface WorkflowExplanation {
    state: "applied" | "unavailable" | "rejected";
    summary: string;
    steps: Array<{ key: string; explanation: string }>;
    outcomes: string;
    model?: string;
    generatedAt: string;
    note?: string;
}

const explanationCache = new Map<string, WorkflowExplanation>();

/** Validated, non-structural AI explanation (cached per workflow fingerprint). */
export async function explainWorkflow(
    repository: string,
    workflow: Workflow
): Promise<WorkflowExplanation> {

    const cacheKey = [
        repository,
        workflow.id,
        workflow.provenance.graphFingerprint
    ].join("|");

    const cached = explanationCache.get(cacheKey);

    if (cached) {
        return cached;
    }

    const response = await fetch(
        `${BASE}/workflows/${encodeURIComponent(workflow.id)}/explain` +
            `?repository=${encodeURIComponent(repository)}`,
        { method: "POST", headers: await authorizationHeaders() }
    );

    if (!response.ok) {
        throw new Error(await readError(response, "Explanation failed"));
    }

    const explanation = (await response.json()) as WorkflowExplanation;

    explanationCache.set(cacheKey, explanation);

    return explanation;
}

/** Clears cached explanations (after a new analysis). */
export function clearExplanationCache(): void {
    explanationCache.clear();
}

/* ---------------------------------------------------------------------
 * Build 8.2 — business journeys
 * ------------------------------------------------------------------ */

const journeyCache = new Map<string, JourneyListResponse>();

export async function fetchJourneys(
    repositoryId: string
): Promise<JourneyListResponse> {

    const cached = journeyCache.get(repositoryId);

    if (cached) {
        return cached;
    }

    const response = await fetch(
        `${BASE}/journeys?repositoryId=${encodeURIComponent(repositoryId)}`,
        { headers: await authorizationHeaders() }
    );

    if (!response.ok) {
        throw new Error(await readError(response, "Could not load journeys"));
    }

    const body = (await response.json()) as JourneyListResponse;

    journeyCache.set(repositoryId, body);

    return body;
}

export async function fetchJourney(
    repositoryId: string,
    journeyId: string
): Promise<Journey> {

    const response = await fetch(
        `${BASE}/journeys/${encodeURIComponent(journeyId)}` +
            `?repositoryId=${encodeURIComponent(repositoryId)}`,
        { headers: await authorizationHeaders() }
    );

    if (!response.ok) {
        throw new Error(await readError(response, "Could not load the journey"));
    }

    return (await response.json()) as Journey;
}

/** Clears cached journeys (after a new analysis). */
export function clearJourneyCache(): void {
    journeyCache.clear();
}

export interface FlowListItem {
    id: string;
    title: string;
    summary: string;
    layers: string[];
    gapCount: number;
    group: "Main flows" | "Other flows" | "Backend flows";
}

export async function listFlows(repositoryId: string): Promise<{
    flows: FlowListItem[];
    unsupportedReason: string | null;
}> {
    const response = await fetch(
        `${BASE}/flows?repositoryId=${encodeURIComponent(repositoryId)}`,
        { headers: await authorizationHeaders() }
    );
    if (!response.ok) {
        throw new Error(await readError(response, "Could not load flows"));
    }
    return response.json();
}

export async function fetchFlow(repositoryId: string, flowId: string): Promise<Record<string, unknown>> {
    const response = await fetch(
        `${BASE}/flows/${encodeURIComponent(flowId)}?repositoryId=${encodeURIComponent(repositoryId)}`,
        { headers: await authorizationHeaders() }
    );
    if (!response.ok) {
        throw new Error(await readError(response, "Could not load the flow"));
    }
    return response.json();
}

export async function fetchEntityRelations(
    repositoryId: string,
    entityId: string
): Promise<{ uses: Array<{ id: string; file: string; symbol: string }>; usedBy: Array<{ id: string; file: string; symbol: string }> }> {
    const query = new URLSearchParams({ repositoryId, entityId });
    const response = await fetch(`${BASE}/entities/relations?${query.toString()}`, {
        headers: await authorizationHeaders()
    });
    if (!response.ok) {
        throw new Error(await readError(response, "Could not load relations"));
    }
    return response.json();
}

export async function loadImpact(repositoryId: string): Promise<{
    requirement?: string;
    payload?: Record<string, unknown> | null;
    markdown?: string;
}> {
    const response = await fetch(
        `${BASE}/impact?repositoryId=${encodeURIComponent(repositoryId)}`,
        { headers: await authorizationHeaders() }
    );
    if (!response.ok) {
        throw new Error(await readError(response, "Could not load the saved impact"));
    }
    return response.json();
}

export async function understandImpact(repositoryId: string, requirement: string): Promise<{
    understood: string[];
    candidates: Array<{ id: string; label: string }>;
}> {
    const response = await fetch(
        `${BASE}/impact/understand?repositoryId=${encodeURIComponent(repositoryId)}`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json", ...(await authorizationHeaders()) },
            body: JSON.stringify({ requirement })
        }
    );
    if (!response.ok) {
        throw new Error(await readError(response, "Could not understand the requirement"));
    }
    return response.json();
}

export async function checkImpact(
    repositoryId: string,
    requirement: string,
    startIds: string[]
): Promise<{
    hits: Array<{ id: string; reason: string }>;
    newFiles: Array<{ path: string; layer: string; reason: string }>;
    flows: string[];
    incomplete: boolean;
    verdict: { level: string; sentences: string[]; estimate: string; formula: string };
}> {
    const response = await fetch(
        `${BASE}/impact/check?repositoryId=${encodeURIComponent(repositoryId)}`,
        {
            method: "POST",
            headers: { "Content-Type": "application/json", ...(await authorizationHeaders()) },
            body: JSON.stringify({ requirement, startIds })
        }
    );
    if (!response.ok) {
        throw new Error(await readError(response, "Could not check the impact"));
    }
    return response.json();
}

export async function exportImpact(repositoryId: string): Promise<string> {
    const response = await fetch(
        `${BASE}/impact/export?repositoryId=${encodeURIComponent(repositoryId)}`,
        {
            method: "POST",
            headers: await authorizationHeaders()
        }
    );
    if (!response.ok) {
        throw new Error(await readError(response, "Could not export the plan"));
    }
    const body = await response.json() as { markdown: string };
    return body.markdown;
}

export async function fetchRepositorySummary(repositoryId: string): Promise<{
    summary: {
        fileCount?: number;
        nodeCount?: number;
        relationshipCount?: number;
        flowCount?: number;
        analysedAt?: string;
    } | null;
}> {
    const response = await fetch(
        `${BASE}/repositories/${encodeURIComponent(repositoryId)}/summary`,
        { headers: await authorizationHeaders() }
    );
    if (!response.ok) {
        throw new Error(await readError(response, "Could not load the summary"));
    }
    return response.json();
}
