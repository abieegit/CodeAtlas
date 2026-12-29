import { describe, expect, it, vi } from "vitest";

import request from "supertest";

vi.mock("../services/auth.service", () => ({
    verifyAccessToken: vi.fn(async () => ({ id: "user-a", email: "a@example.com" }))
}));

vi.mock("../services/repositories.service", () => ({
    findRepositoryForUser: vi.fn(async () => ({ id: "repo-1", name: "demo" })),
    createRepository: vi.fn(),
    listRepositoriesForUser: vi.fn(async () => []),
    updateRepositoryOutcome: vi.fn()
}));

import { app } from "../server";

describe("retired journey and workflow routes", () => {
    it("no longer serves /api/journeys", async () => {
        const response = await request(app)
            .get("/api/journeys?repositoryId=repo-1")
            .set({ Authorization: "Bearer token" });
        expect(response.status).toBe(404);
    });

    it("no longer serves /api/workflows", async () => {
        const response = await request(app)
            .get("/api/workflows?repository=repo-1")
            .set({ Authorization: "Bearer token" });
        expect(response.status).toBe(404);
    });
});
