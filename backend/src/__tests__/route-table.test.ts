import { describe, expect, it } from "vitest";

import { buildJourneys } from "../services/workflow/journey.service";

import {
    buildRouteTable,
    normalizePath,
    pathShape,
    resolvePathToEntity
} from "../services/workflow/route-table";

import type { FileWorkflowEvidence, GraphData, GraphNode } from "../models/graph.types";

/*
 * Build 8.3 — a URL path must resolve to the page entity it renders, and two
 * page flows must chain only when a real `navigate()` target connects them.
 */

function evidence(overrides: Partial<FileWorkflowEvidence> = {}): FileWorkflowEvidence {
    return {
        routes: [],
        requests: [],
        mounts: [],
        units: [],
        unresolved: [],
        selfCalls: [],
        external: [],
        truncated: false,
        schemaVersion: 2,
        ...overrides
    };
}

function fn(id: string, filePath: string, name: string, exported = false): GraphNode {
    return {
        id,
        type: "Function",
        name,
        filePath,
        startLine: 1,
        endLine: 10,
        inDefaultScope: true,
        exported
    };
}

function file(filePath: string, workflowEvidence: FileWorkflowEvidence): GraphNode {
    return {
        id: `file:${filePath}`,
        type: "File",
        name: filePath.split("/").pop() ?? filePath,
        filePath,
        startLine: 1,
        endLine: 100,
        inDefaultScope: true,
        workflowEvidence
    };
}

describe("Build 8.3 — path normalisation and shapes", () => {

    it("normalises paths", () => {
        expect(normalizePath("dashboard")).toBe("/dashboard");
        expect(normalizePath("/dashboard/")).toBe("/dashboard");
        expect(normalizePath("/orders?page=2")).toBe("/orders");
        expect(normalizePath("")).toBe("/");
    });

    it("treats dynamic and concrete segments as the same shape", () => {
        expect(pathShape("/product/:id")).toBe("/product/*");
        expect(pathShape("/product/42")).toBe("/product/*");
        expect(pathShape("/login")).toBe("/login");
        expect(pathShape("/orders/${id}")).toBe("/orders/*");
        expect(pathShape("/orders/[id]")).toBe("/orders/*");
    });
});

describe("Build 8.3 — route table", () => {

    const graph: GraphData = {
        nodes: [
            fn("function:pages/Dashboard.tsx:Dashboard", "pages/Dashboard.tsx", "Dashboard"),
            fn("function:pages/Checkout.tsx:Checkout", "pages/Checkout.tsx", "Checkout"),
            file(
                "app.tsx",
                evidence({
                    navigations: [
                        {
                            kind: "route-def",
                            targetPath: "/dashboard",
                            targetStatic: true,
                            componentName: "Dashboard",
                            callerId: null,
                            filePath: "app.tsx",
                            line: 5
                        },
                        {
                            kind: "route-def",
                            targetPath: "/checkout/:id",
                            targetStatic: true,
                            componentName: "Checkout",
                            callerId: null,
                            filePath: "app.tsx",
                            line: 6
                        }
                    ]
                })
            )
        ],
        relationships: []
    };

    const table = buildRouteTable(graph);

    it("maps a path to the component entity it renders", () => {
        expect(resolvePathToEntity(table, "/dashboard")).toBe(
            "function:pages/Dashboard.tsx:Dashboard"
        );
    });

    it("resolves a concrete target against a dynamic route", () => {
        expect(resolvePathToEntity(table, "/checkout/42")).toBe(
            "function:pages/Checkout.tsx:Checkout"
        );
    });

    it("does not invent a page for an unknown path", () => {
        expect(resolvePathToEntity(table, "/nowhere")).toBeNull();
    });
});

describe("Build 8.3 — multi-page chaining", () => {

    /*
     * A login handler navigates to /dashboard; a separate Dashboard flow
     * (an exported component with a real call) is the page that /dashboard
     * renders. The two must become one journey, evidence-based.
     */
    const graph: GraphData = {
        nodes: [
            fn("function:pages/Login.tsx:handleSubmit", "pages/Login.tsx", "handleSubmit"),
            fn(
                "function:pages/Dashboard.tsx:Dashboard",
                "pages/Dashboard.tsx",
                "Dashboard",
                true
            ),
            fn("function:pages/Dashboard.tsx:loadData", "pages/Dashboard.tsx", "loadData", true),
            file(
                "pages/Login.tsx",
                evidence({
                    uiEvents: [
                        {
                            handler: "onSubmit",
                            handlerName: "handleSubmit",
                            handlerId: "function:pages/Login.tsx:handleSubmit",
                            componentName: "Login",
                            filePath: "pages/Login.tsx",
                            line: 20
                        }
                    ],
                    navigations: [
                        {
                            kind: "navigate",
                            targetPath: "/dashboard",
                            targetStatic: true,
                            componentName: null,
                            callerId: "function:pages/Login.tsx:handleSubmit",
                            filePath: "pages/Login.tsx",
                            line: 24
                        }
                    ]
                })
            ),
            file(
                "pages/Dashboard.tsx",
                evidence({ units: [] })
            ),
            file(
                "app.tsx",
                evidence({
                    navigations: [
                        {
                            kind: "route-def",
                            targetPath: "/dashboard",
                            targetStatic: true,
                            componentName: "Dashboard",
                            callerId: null,
                            filePath: "app.tsx",
                            line: 5
                        }
                    ]
                })
            )
        ],
        relationships: [
            {
                source: "function:pages/Dashboard.tsx:Dashboard",
                target: "function:pages/Dashboard.tsx:loadData",
                type: "CALLS",
                occurrences: [
                    {
                        callId: "pages/Dashboard.tsx:3:1",
                        line: 3,
                        branch: "unconditional",
                        awaited: false,
                        sequence: 1
                    }
                ]
            }
        ]
    };

    const journeys = buildJourneys("demo", graph);

    it("joins the two page flows into one journey", () => {
        const merged = journeys.find((journey) =>
            journey.id.startsWith("journey:merged:")
        );

        expect(merged).toBeDefined();

        const entities = merged!.stages.flatMap((stage) =>
            stage.evidenceRefs
                .filter((ref) => ref.kind === "entity")
                .map((ref) => ref.id)
        );

        expect(entities).toContain("function:pages/Login.tsx:handleSubmit");
        expect(entities).toContain("function:pages/Dashboard.tsx:Dashboard");
    });

    it("connects the pages with navigation evidence", () => {
        const merged = journeys.find((journey) =>
            journey.id.startsWith("journey:merged:")
        );

        expect(
            merged!.edges.some((edge) => edge.relationshipType === "navigation")
        ).toBe(true);
    });

    it("offers the whole flow in plain language", () => {
        const merged = journeys.find((journey) =>
            journey.id.startsWith("journey:merged:")
        );

        expect(merged!.pathSentence).toBeTruthy();
        expect(merged!.pathSentence).toContain("→");
    });

    it("keeps completeness explicit for every journey", () => {
        for (const journey of journeys) {
            expect(["complete", "partial"]).toContain(journey.completeness);
        }
    });
});
