import { beforeEach, describe, expect, it, vi } from "vitest";

import request from "supertest";

import { Flow } from "../contracts/flow.contract";
import { saveFlowResult } from "../services/flows/flow.store";

vi.mock("../services/auth.service", () => ({
    verifyAccessToken: vi.fn(async (token: string) => {
        if (token === "token-a") {
            return { id: "user-a", email: "a@example.com" };
        }
        if (token === "token-b") {
            return { id: "user-b", email: "b@example.com" };
        }
        return null;
    })
}));

const { fetchGraph } = vi.hoisted(() => ({
    fetchGraph: vi.fn(async () => ({ nodes: [], relationships: [] }))
}));

vi.mock("../services/graph.service", () => ({
    verifyConnection: vi.fn(async () => true),
    fetchGraph,
    listRepositories: vi.fn(async () => []),
    saveGraph: vi.fn(async () => undefined)
}));

vi.mock("../services/repositories.service", () => ({
    findRepositoryForUser: vi.fn(async (id: string, userId: string) =>
        id === "repo-1" && userId === "user-a"
            ? {
                id: "repo-1",
                name: "demo",
                summary: { flowCount: 1, fileCount: 2 }
            }
            : null
    ),
    createRepository: vi.fn(),
    deleteRepository: vi.fn(),
    listRepositoriesForUser: vi.fn(async () => []),
    setRepositorySourceKey: vi.fn(),
    updateRepositoryOutcome: vi.fn()
}));

import { app } from "../server";

const AUTH_A = { Authorization: "Bearer token-a" };
const AUTH_B = { Authorization: "Bearer token-b" };

const flow: Flow = {
    id: "flow-1",
    title: "User create order flow",
    titleOriginal: "User create order flow",
    languages: ["js"],
    actor: "user",
    entry: {
        kind: "ui_event",
        label: "submitOrder",
        evidence: { file: "pages/Cart.jsx", startLine: 1, endLine: 4, symbol: "submitOrder" }
    },
    summary: "submitOrder -> POST /orders",
    layers: ["page", "route", "data"],
    score: 8,
    steps: [{
        id: "s1",
        kind: "ui_event",
        lane: "page",
        label: "submitOrder",
        entityId: "function:pages/Cart.jsx:submitOrder",
        evidence: { file: "pages/Cart.jsx", startLine: 1, endLine: 4, symbol: "submitOrder" },
        origin: "static",
        confidence: 1
    }],
    edges: [],
    gaps: [],
    groups: [],
    stats: { stepCount: 1, helperCount: 0, gapCount: 0 },
    reworded: false,
    group: "Main flows"
};

beforeEach(async () => {
    vi.clearAllMocks();
    await saveFlowResult({
        repositoryId: "repo-1",
        userId: "user-a",
        schemaVersion: 3,
        flows: [flow],
        stats: {
            flowCount: 1,
            hiddenNoiseRoots: 2,
            totalRoots: 3,
            evidenceFailures: 0,
            unsupportedReason: null
        },
        computedAt: "2026-12-17T00:00:00.000Z"
    });
});

describe("GET /api/flows", () => {
    it("requires authentication", async () => {
        const response = await request(app).get("/api/flows?repositoryId=repo-1");
        expect(response.status).toBe(401);
    });

    it("returns 404 for another user", async () => {
        const response = await request(app)
            .get("/api/flows?repositoryId=repo-1")
            .set(AUTH_B);
        expect(response.status).toBe(404);
        expect(fetchGraph).not.toHaveBeenCalled();
    });

    it("lists stored flows without reading the graph", async () => {
        const response = await request(app)
            .get("/api/flows?repositoryId=repo-1")
            .set(AUTH_A);
        expect(response.status).toBe(200);
        expect(response.body.flows[0].title).toBe("User create order flow");
        expect(response.body.flows[0].gapCount).toBe(0);
        expect(fetchGraph).not.toHaveBeenCalled();
    });

    it("returns the full flow", async () => {
        const response = await request(app)
            .get("/api/flows/flow-1?repositoryId=repo-1")
            .set(AUTH_A);
        expect(response.status).toBe(200);
        expect(response.body.steps).toHaveLength(1);
        expect(response.body.entry.evidence.file).toBe("pages/Cart.jsx");
    });

    it("returns the repository summary", async () => {
        const response = await request(app)
            .get("/api/repositories/repo-1/summary")
            .set(AUTH_A);
        expect(response.status).toBe(200);
        expect(response.body.summary.flowCount).toBe(1);
    });
});
