import { beforeEach, describe, expect, it, vi } from "vitest";

import request from "supertest";

/*
 * Build 08 — source retrieval security. Only the early-validation paths are
 * exercised here (no R2/zip needed): authentication, ownership, path
 * traversal, unknown-file and line-range guards.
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

const { repoRow } = vi.hoisted(() => ({
    repoRow: {
        id: "repo-1",
        user_id: "user-a",
        name: "demo",
        source_type: "zip",
        status: "completed",
        graph_persisted: true,
        node_count: 1,
        relationship_count: 0,
        source_object_key: "repositories/user-a/repo-1/source.zip",
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z"
    }
}));

vi.mock("../services/repositories.service", () => ({
    findRepositoryForUser: vi.fn(async (id: string, userId: string) =>
        id === "repo-1" && userId === "user-a" ? repoRow : null
    ),
    createRepository: vi.fn(),
    deleteRepository: vi.fn(),
    listRepositoriesForUser: vi.fn(async () => []),
    setRepositorySourceKey: vi.fn(),
    updateRepositoryOutcome: vi.fn()
}));

vi.mock("../services/graph.service", () => ({
    verifyConnection: vi.fn(async () => true),
    fetchGraph: vi.fn(async () => ({
        nodes: [
            {
                id: "file:src/app.ts",
                type: "File",
                name: "app.ts",
                filePath: "src/app.ts",
                startLine: 1,
                endLine: 120
            }
        ],
        relationships: []
    })),
    listRepositories: vi.fn(async () => []),
    saveGraph: vi.fn(async () => undefined)
}));

import { app } from "../server";

const AUTH_A = { Authorization: "Bearer token-a" };
const AUTH_B = { Authorization: "Bearer token-b" };

beforeEach(() => {
    vi.clearAllMocks();
});

describe("Build 08 — source retrieval security", () => {

    it("requires authentication", async () => {
        const response = await request(app).get(
            "/api/repositories/repo-1/source?path=src/app.ts"
        );
        expect(response.status).toBe(401);
    });

    it("hides another user's repository source behind 404", async () => {
        const response = await request(app)
            .get("/api/repositories/repo-1/source?path=src/app.ts")
            .set(AUTH_B);
        expect(response.status).toBe(404);
    });

    it("rejects a path that is not a File node in the graph", async () => {
        const response = await request(app)
            .get("/api/repositories/repo-1/source?path=package.json")
            .set(AUTH_A);
        expect(response.status).toBe(404);
    });

    it("rejects path traversal", async () => {
        const response = await request(app)
            .get("/api/repositories/repo-1/source?path=../../etc/passwd")
            .set(AUTH_A);
        expect(response.status).toBe(400);
    });

    it("rejects an over-wide line range", async () => {
        const response = await request(app)
            .get("/api/repositories/repo-1/source?path=src/app.ts&start=1&end=9999")
            .set(AUTH_A);
        expect(response.status).toBe(400);
    });

    it("requires a path", async () => {
        const response = await request(app)
            .get("/api/repositories/repo-1/source")
            .set(AUTH_A);
        expect(response.status).toBe(400);
    });
});
