import { beforeEach, describe, expect, it, vi } from "vitest";

import request from "supertest";

/*
 * Build 8.2 — journey API routing + ownership. The journey engine is mocked
 * here (it has its own tests); this suite proves auth, ownership and that a
 * foreign repository is a non-disclosing 404.
 */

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

const journey = {
    id: "journey:order",
    repository: "demo",
    title: "Creates an order",
    description: "Start → Saves → Ends",
    stages: [
        {
            id: "stage:0",
            label: "Creates an order",
            description: "Creates an order",
            category: "backend",
            evidenceRefs: [{ kind: "route", filePath: "routes.ts", line: 1 }],
            sourceReferences: [{ filePath: "routes.ts", startLine: 1, endLine: 1 }]
        }
    ],
    edges: [],
    branches: [],
    provenance: [],
    completeness: "complete",
    confidence: "medium",
    workflowIds: ["wf:order"],
    evidenceVersion: "v2"
};

vi.mock("../services/repositories.service", () => ({
    findRepositoryForUser: vi.fn(async (id: string, userId: string) =>
        id === "repo-1" && userId === "user-a" ? { id: "repo-1", name: "demo" } : null
    ),
    createRepository: vi.fn(),
    deleteRepository: vi.fn(),
    listRepositoriesForUser: vi.fn(async () => []),
    setRepositorySourceKey: vi.fn(),
    updateRepositoryOutcome: vi.fn()
}));

vi.mock("../services/graph.service", () => ({
    verifyConnection: vi.fn(async () => true),
    fetchGraph: vi.fn(async () => ({ nodes: [], relationships: [] })),
    listRepositories: vi.fn(async () => []),
    saveGraph: vi.fn(async () => undefined)
}));

vi.mock("../services/workflow/journey.service", () => ({
    buildJourneys: vi.fn(() => [journey])
}));

import { app } from "../server";

const AUTH_A = { Authorization: "Bearer token-a" };
const AUTH_B = { Authorization: "Bearer token-b" };

beforeEach(() => {
    vi.clearAllMocks();
});

describe("Build 8.2 — journey API", () => {

    it("requires authentication", async () => {
        const response = await request(app).get(
            "/api/journeys?repositoryId=repo-1"
        );
        expect(response.status).toBe(401);
    });

    it("requires a repositoryId", async () => {
        const response = await request(app)
            .get("/api/journeys")
            .set(AUTH_A);
        expect(response.status).toBe(400);
    });

    it("hides another user's repository", async () => {
        const response = await request(app)
            .get("/api/journeys?repositoryId=repo-1")
            .set(AUTH_B);
        expect(response.status).toBe(404);
    });

    it("lists journeys for the owner", async () => {
        const response = await request(app)
            .get("/api/journeys?repositoryId=repo-1")
            .set(AUTH_A);

        expect(response.status).toBe(200);
        expect(response.body.count).toBe(1);
        expect(response.body.journeys[0].title).toBe("Creates an order");
    });

    it("returns one journey for the owner", async () => {
        const response = await request(app)
            .get("/api/journeys/journey:order?repositoryId=repo-1")
            .set(AUTH_A);

        expect(response.status).toBe(200);
        expect(response.body.id).toBe("journey:order");
    });

    it("404s for an unknown journey", async () => {
        const response = await request(app)
            .get("/api/journeys/journey:nope?repositoryId=repo-1")
            .set(AUTH_A);

        expect(response.status).toBe(404);
    });
});
