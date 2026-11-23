import { describe, expect, it } from "vitest";

import {
    groupJourneys,
    humanizeName,
    HONESTY_NOTE,
    journeyHeadline,
    pathLabel,
    stepSentence,
    summaryTitle
} from "./coreFlow";

import type { Workflow, WorkflowPath, WorkflowStep, WorkflowSummary } from "./workflow";

function step(
    kind: WorkflowStep["kind"],
    label: string,
    overrides: Partial<WorkflowStep> = {}
): WorkflowStep {
    return {
        key: `k:${kind}:${label}`,
        label,
        kind,
        entityId: null,
        filePath: "src/a.ts",
        line: 1,
        evidence: "resolved",
        ...overrides
    };
}

function summary(overrides: Partial<WorkflowSummary> = {}): WorkflowSummary {
    return {
        id: "wf:x",
        title: "x — call path",
        entryLabel: "x",
        stepCount: 3,
        pathCount: 1,
        hasHttpBoundary: false,
        branchCount: 0,
        unresolvedCount: 0,
        evidenceVersion: "v2",
        ...overrides
    };
}

describe("Build 8.1 — plain-language naming", () => {

    it("humanizes identifiers and strips plumbing suffixes", () => {
        expect(humanizeName("submitHandler")).toBe("Submit");
        expect(humanizeName("calcPrices")).toBe("Calculate Prices");
        expect(humanizeName("verifyPayPalPayment")).toBe("Verify Pay Pal Payment");
        expect(humanizeName("loginUser")).toBe("Log in User");
    });

    it("turns routes into plain actions", () => {
        expect(stepSentence(step("route", "POST /api/orders"))).toBe(
            "Creates an order"
        );
        expect(stepSentence(step("route", "GET /api/orders"))).toBe("Loads orders");
        expect(stepSentence(step("route", "DELETE /api/orders/:id"))).toBe(
            "Deletes an order"
        );
    });

    it("turns database calls and navigation into plain actions", () => {
        expect(stepSentence(step("database", "findOne(User) — read"))).toBe(
            "Checks the User"
        );
        expect(stepSentence(step("database", "create(Order) — create"))).toBe(
            "Saves the Order"
        );
        expect(stepSentence(step("navigation", "navigate /checkout"))).toBe(
            "Opens checkout"
        );
    });

    it("never emits technical badges for the new step kinds", () => {
        for (const kind of ["route", "database", "navigation", "state", "entry"] as const) {
            expect(stepSentence(step(kind, "foo"))).not.toMatch(
                /ENTRY|CALL|END|resolved|ambiguous/
            );
        }
    });

    it("gives journeys plain titles", () => {
        expect(summaryTitle(summary({ entryType: "api_route", entryLabel: "POST /api/orders" }))).toBe(
            "Creates an order"
        );
        expect(summaryTitle(summary({ entryType: "ui_event", entryLabel: "submitHandler" }))).toBe(
            "Submit"
        );
    });
});

describe("Build 8.1 — journey grouping", () => {

    it("keeps business journeys primary and technical chains separate", () => {
        const groups = groupJourneys([
            summary({ id: "a", entryType: "api_route", entryLabel: "POST /api/orders", rankingScore: 50 }),
            summary({ id: "b", entryType: "exported_callable", entryLabel: "calcPrices", rankingScore: 40 }),
            summary({ id: "c", entryType: "ui_event", entryLabel: "submitHandler", rankingScore: 30 }),
            summary({ id: "d", entryType: "exported_callable", entryLabel: "verifyPayPalPayment", rankingScore: 20 })
        ]);

        expect(groups.primary.map((entry) => entry.id)).toEqual(["a", "c"]);
        expect(groups.technical.map((entry) => entry.id)).toEqual(["b", "d"]);
    });

    it("caps the primary journeys at five", () => {
        const many = Array.from({ length: 8 }, (_, index) =>
            summary({
                id: `j${index}`,
                entryType: "api_route",
                entryLabel: `POST /api/resource${index}`,
                rankingScore: 100 - index
            })
        );

        expect(groupJourneys(many).primary).toHaveLength(5);
    });

    it("labels outcome paths in plain language", () => {
        const error: WorkflowPath = { id: "path:error", label: "x", kind: "error", stepKeys: ["a"] };
        const branch: WorkflowPath = { id: "path:branch:1", label: "x", kind: "branch", condition: "!user", stepKeys: ["a"] };

        expect(pathLabel(error)).toBe("If it fails");
        expect(pathLabel(branch)).toBe("If !user");
    });

    it("builds a plain headline and summary for a workflow", () => {
        const workflow = {
            id: "wf",
            repository: "demo",
            title: "createOrder — call path",
            description: "",
            entryKey: "entry",
            steps: [
                step("route", "POST /api/orders", { key: "entry" }),
                step("database", "create(Order) — create"),
                step("navigation", "navigate /receipt")
            ],
            edges: [],
            paths: [],
            provenance: {
                graphFingerprint: "x",
                evidenceVersion: "v2",
                resolvedCalls: 0,
                unresolvedCalls: 0,
                selfCalls: 0,
                httpBoundaries: 0,
                branchPoints: 0,
                truncated: false,
                maxDepth: 10,
                maxSteps: 24
            },
            refinement: { state: "not-requested" }
        } as Workflow;

        const headline = journeyHeadline(workflow);

        expect(headline.title).toBe("Creates an order");
        expect(headline.summary).toContain("Saves the Order");
        expect(headline.summary).toContain("Opens receipt");
        expect(HONESTY_NOTE).toMatch(/not a live user recording/i);
    });
});
