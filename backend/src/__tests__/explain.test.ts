import { describe, expect, it } from "vitest";

import { validateExplanation } from "../services/workflow/refine.service";

import type { Workflow } from "../services/workflow/workflow.types";

/*
 * Build 08 — explanation validation. Proves the model can only explain
 * existing steps: invented keys/non-strings are dropped and the workflow
 * object is never mutated.
 */

function workflow(): Workflow {
    return {
        id: "wf:demo",
        repository: "demo",
        title: "Login — call path",
        description: "Statically reconstructed candidate path.",
        entryKey: "step:login",
        steps: [
            {
                key: "step:login",
                label: "login",
                kind: "entry",
                entityId: "function:src/login.ts:login",
                filePath: "src/login.ts",
                line: 2,
                evidence: "resolved"
            },
            {
                key: "step:save",
                label: "save",
                kind: "database",
                entityId: "function:src/login.ts:save",
                filePath: "src/login.ts",
                line: 8,
                evidence: "resolved"
            }
        ],
        edges: [
            {
                from: "step:login",
                to: "step:save",
                kind: "db",
                evidence: "resolved"
            }
        ],
        paths: [
            {
                id: "path:main",
                label: "Main path",
                kind: "main",
                stepKeys: ["step:login", "step:save"]
            }
        ],
        provenance: {
            graphFingerprint: "2:CALLS=1:ev=1",
            evidenceVersion: "v2",
            resolvedCalls: 1,
            unresolvedCalls: 0,
            selfCalls: 0,
            httpBoundaries: 0,
            branchPoints: 0,
            truncated: false,
            maxDepth: 10,
            maxSteps: 24
        },
        refinement: { state: "not-requested" }
    };
}

describe("Build 08 — explanation validation", () => {

    it("keeps known step keys and drops invented ones", () => {
        const base = workflow();

        const { explanation, rejected } = validateExplanation(base, {
            summary: "Authenticates a user and persists them.",
            steps: [
                { key: "step:login", explanation: "Submits credentials." },
                { key: "invented", explanation: "Fabricated." },
                { key: "step:save", explanation: 42 }
            ],
            outcomes: "Success (session) or failure."
        });

        expect(explanation.state).toBe("applied");
        expect(explanation.steps).toHaveLength(1);
        expect(explanation.steps[0].key).toBe("step:login");
        expect(rejected).toBe(2);
    });

    it("never mutates the workflow structure", () => {
        const base = workflow();
        const before = JSON.stringify(base);

        validateExplanation(base, {
            summary: "x",
            steps: [{ key: "invented", explanation: "y" }],
            outcomes: "z"
        });

        expect(JSON.stringify(base)).toBe(before);
    });

    it("falls back deterministically when nothing valid comes back", () => {
        const base = workflow();

        const { explanation } = validateExplanation(base, {});

        expect(explanation.summary).toBeTruthy();
        expect(explanation.steps).toHaveLength(0);
        expect(explanation.state).toBe("rejected");
    });
});
