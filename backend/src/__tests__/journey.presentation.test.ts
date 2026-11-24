import { afterEach, describe, expect, it } from "vitest";

import { env } from "../config/env";

import {
    deterministicPresentation,
    presentJourney,
    validatePresentation
} from "../services/workflow/journey-presentation.service";

import type { Journey } from "../services/workflow/journey.types";

function journey(): Journey {
    return {
        id: "journey:x",
        repository: "demo",
        title: "Log in",
        description: "Login → Dashboard",
        stages: [
            {
                id: "stage:0",
                label: "Login",
                description: "The user signs in",
                category: "user_action",
                evidenceRefs: [{ kind: "entity", id: "function:login.ts:login", filePath: "login.ts", line: 1 }],
                sourceReferences: [{ filePath: "login.ts", startLine: 1, endLine: 2 }]
            },
            {
                id: "stage:1",
                label: "Dashboard",
                description: "The dashboard opens",
                category: "outcome",
                evidenceRefs: [{ kind: "entity", id: "function:db.ts:show", filePath: "db.ts", line: 1 }],
                sourceReferences: [{ filePath: "db.ts", startLine: 1, endLine: 2 }]
            }
        ],
        edges: [],
        branches: [],
        provenance: [],
        completeness: "complete",
        confidence: "medium",
        workflowIds: ["wf"],
        evidenceVersion: "v2"
    };
}

const originalKey = env.llm.key;

afterEach(() => {
    env.llm.key = originalKey;
});

describe("Build 8.2 — Groq journey presentation", () => {

    it("keeps known stage ids and drops invented ones", () => {
        const base = journey();
        const before = JSON.stringify(base);

        const { presentation, rejected } = validatePresentation(base, {
            title: "Signing in",
            summary: "A user signs in and reaches the dashboard.",
            stages: [
                { stageId: "stage:0", text: "The user enters credentials." },
                { stageId: "invented", text: "Fabricated step." },
                { stageId: "stage:1", text: 42 }
            ],
            outcomes: "Success or failure."
        });

        expect(presentation.state).toBe("applied");
        expect(presentation.stages).toHaveLength(1);
        expect(presentation.stages[0].stageId).toBe("stage:0");
        expect(rejected).toBe(2);
        expect(JSON.stringify(base)).toBe(before);
    });

    it("falls back deterministically when the model is unavailable", async () => {
        env.llm.key = "";

        const base = journey();
        const presentation = await presentJourney("demo", base);

        expect(presentation.state).toBe("unavailable");
        expect(presentation.title).toBe("Log in");
        expect(presentation.stages).toHaveLength(2);
        expect(presentation.stages.map((stage) => stage.stageId)).toEqual([
            "stage:0",
            "stage:1"
        ]);
    });

    it("deterministic presentation never invents stages", () => {
        const base = journey();
        const presentation = deterministicPresentation(base, "rejected", "nope");

        expect(presentation.stages.map((stage) => stage.stageId).sort()).toEqual([
            "stage:0",
            "stage:1"
        ]);
        expect(presentation.state).toBe("rejected");
    });
});
