import { describe, expect, it } from "vitest";

import { presentStep } from "./coremation";

import type { WorkflowStep } from "./workflow";

/*
 * Build 08 — the new workflow step kinds render with distinct text badges
 * (so meaning is never carried by colour alone) and unresolved/ambiguous
 * evidence stays dashed.
 */

function step(
    kind: WorkflowStep["kind"],
    overrides: Partial<WorkflowStep> = {}
): WorkflowStep {
    return {
        key: "k",
        label: "x",
        kind,
        entityId: null,
        filePath: "src/a.ts",
        line: 1,
        evidence: "resolved",
        ...overrides
    };
}

describe("Build 08 — new workflow step kinds", () => {

    it("badges UI events, database, state and navigation steps", () => {
        expect(presentStep(step("ui_event")).badge).toBe("UI");
        expect(presentStep(step("frontend_route")).badge).toBe("PAGE");
        expect(presentStep(step("database")).badge).toBe("DB");
        expect(presentStep(step("state")).badge).toBe("STATE");
        expect(presentStep(step("navigation")).badge).toBe("NAV");
    });

    it("keeps ambiguous evidence visibly dashed", () => {
        expect(presentStep(step("database", { evidence: "ambiguous" })).dashed).toBe(
            true
        );
        expect(presentStep(step("database")).dashed).toBe(false);
    });
});
