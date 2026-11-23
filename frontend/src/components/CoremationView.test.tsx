import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import CoremationView from "./CoremationView";

import type { Workflow, WorkflowListResponse } from "../workflow";

/*
 * Build 8.1 — business-journey explorer. Tests the plain-language journey
 * list, the step sentences, the secure "View code" action and that technical
 * terminology is gone from the default experience.
 */

vi.mock("../api", () => ({
    fetchWorkflows: vi.fn(),
    fetchWorkflow: vi.fn(),
    fetchSource: vi.fn()
}));

import { fetchSource, fetchWorkflow, fetchWorkflows } from "../api";

const fetchWorkflowsMock = vi.mocked(fetchWorkflows);
const fetchWorkflowMock = vi.mocked(fetchWorkflow);
const fetchSourceMock = vi.mocked(fetchSource);

const list = {
    repository: "demo",
    evidenceVersion: "v2",
    count: 2,
    workflows: [
        {
            id: "order",
            title: "createOrder — call path",
            entryLabel: "POST /api/orders",
            entryType: "api_route",
            stepCount: 3,
            pathCount: 1,
            hasHttpBoundary: false,
            branchCount: 0,
            unresolvedCount: 0,
            evidenceVersion: "v2",
            rankingScore: 50
        },
        {
            id: "calc",
            title: "calcPrices — call path",
            entryLabel: "calcPrices",
            entryType: "exported_callable",
            stepCount: 2,
            pathCount: 1,
            hasHttpBoundary: false,
            branchCount: 0,
            unresolvedCount: 0,
            evidenceVersion: "v2",
            rankingScore: 10
        }
    ]
} as unknown as WorkflowListResponse;

const workflow = {
    id: "order",
    repository: "demo",
    title: "createOrder — call path",
    description: "Statically reconstructed candidate path.",
    entryKey: "route:1",
    steps: [
        {
            key: "route:1",
            label: "POST /api/orders",
            kind: "route",
            entityId: "function:orders.ts:createOrder",
            filePath: "routes/orders.ts",
            line: 5,
            evidence: "resolved"
        },
        {
            key: "db:1",
            label: "create(Order) — create",
            kind: "database",
            entityId: "function:orders.ts:createOrder",
            filePath: "routes/orders.ts",
            line: 8,
            evidence: "resolved"
        },
        {
            key: "nav:1",
            label: "navigate /receipt",
            kind: "navigation",
            entityId: "function:orders.ts:createOrder",
            filePath: "routes/orders.ts",
            line: 10,
            evidence: "resolved"
        }
    ],
    edges: [
        { from: "route:1", to: "db:1", kind: "call", evidence: "resolved" },
        { from: "db:1", to: "nav:1", kind: "navigation", evidence: "resolved" }
    ],
    paths: [
        {
            id: "path:main",
            label: "Main path",
            kind: "main",
            stepKeys: ["route:1", "db:1", "nav:1"]
        }
    ],
    provenance: {
        graphFingerprint: "x",
        evidenceVersion: "v2",
        resolvedCalls: 2,
        unresolvedCalls: 0,
        selfCalls: 0,
        httpBoundaries: 0,
        branchPoints: 0,
        truncated: false,
        maxDepth: 10,
        maxSteps: 24
    },
    refinement: { state: "not-requested" }
} as unknown as Workflow;

beforeEach(() => {
    vi.clearAllMocks();
    fetchWorkflowsMock.mockResolvedValue(list);
    fetchWorkflowMock.mockResolvedValue(workflow);
    fetchSourceMock.mockResolvedValue({
        path: "routes/orders.ts",
        startLine: 5,
        endLine: 7,
        lines: ["a", "b", "c"]
    });
});

afterEach(() => {
    cleanup();
});

describe("Build 8.1 — Coremation journey explorer", () => {

    it("shows the selected journey in plain language", async () => {
        render(<CoremationView repository="demo" />);

        expect(
            (await screen.findAllByText(/Creates an order/)).length
        ).toBeGreaterThan(0);

        /* No technical vocabulary in the default experience. */
        expect(
            screen.queryByText(/exported_callable|Evidence v2|ENTRY|CALL/)
        ).toBeNull();
    });

    it("lists business journeys and hides technical paths until asked", async () => {
        render(<CoremationView repository="demo" />);

        await screen.findAllByText(/Creates an order/);

        expect(screen.queryByText("Calculate Prices")).toBeNull();

        fireEvent.click(
            screen.getByRole("button", { name: /More technical paths/ })
        );

        expect(await screen.findByText("Calculate Prices")).toBeInTheDocument();
    });

    it("describes each step as a plain sentence", async () => {
        render(<CoremationView repository="demo" />);

        expect(
            (await screen.findAllByText(/Saves the Order/)).length
        ).toBeGreaterThan(0);
        expect(
            (await screen.findAllByText(/Opens receipt/)).length
        ).toBeGreaterThan(0);
    });

    it("opens the source for the selected step", async () => {
        render(<CoremationView repository="demo" />);

        await screen.findAllByText(/Creates an order/);

        fireEvent.click(screen.getByRole("button", { name: "View code" }));

        expect(fetchSourceMock).toHaveBeenCalled();
        expect(await screen.findByText(/5: a/)).toBeInTheDocument();
    });

    it("offers a Replay journey action and the honesty note", async () => {
        render(<CoremationView repository="demo" />);

        await screen.findAllByText(/Creates an order/);

        expect(
            screen.getByRole("button", { name: "Replay journey" })
        ).toBeInTheDocument();
        expect(
            screen.getAllByText(/not a live user recording/i).length
        ).toBeGreaterThan(0);
    });

    it("explains honestly when no user-facing journey exists", async () => {
        fetchWorkflowsMock.mockResolvedValue({
            repository: "demo",
            evidenceVersion: "v2",
            count: 0,
            workflows: []
        });

        render(<CoremationView repository="demo" />);

        expect(
            await screen.findByText(/No user-facing journey was found/i)
        ).toBeInTheDocument();
    });
});
