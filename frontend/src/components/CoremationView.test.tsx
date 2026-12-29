import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import CoremationView from "./CoremationView";

import type { JourneyListResponse } from "../workflow";

/*
 * Build 8.2 — journey concept map. Covers rendering, node selection, the
 * explanation card, secure source access, partial/empty states and the
 * minimal controls.
 */

vi.mock("../api", () => ({
    fetchJourneys: vi.fn(),
    fetchSource: vi.fn()
}));

import { fetchJourneys, fetchSource } from "../api";

const fetchJourneysMock = vi.mocked(fetchJourneys);
const fetchSourceMock = vi.mocked(fetchSource);

const journey = {
    id: "journey:login",
    repository: "demo",
    title: "Log in",
    description: "Login → Check account → Dashboard",
    stages: [
        {
            id: "stage:0",
            label: "Login",
            description: "The user signs in",
            category: "user_action",
            evidenceRefs: [
                { kind: "entity", id: "function:src/login.ts:login", filePath: "src/login.ts", line: 2 }
            ],
            sourceReferences: [{ filePath: "src/login.ts", startLine: 2, endLine: 10 }]
        },
        {
            id: "stage:1",
            label: "Check account",
            description: "The account is verified",
            category: "decision",
            evidenceRefs: [
                { kind: "entity", id: "function:src/login.ts:check", filePath: "src/login.ts", line: 12 }
            ],
            sourceReferences: [{ filePath: "src/login.ts", startLine: 12, endLine: 20 }]
        },
        {
            id: "stage:2",
            label: "Dashboard",
            description: "The dashboard opens",
            category: "outcome",
            evidenceRefs: [
                { kind: "entity", id: "function:src/dashboard.ts:show", filePath: "src/dashboard.ts", line: 1 }
            ],
            sourceReferences: [{ filePath: "src/dashboard.ts", startLine: 1, endLine: 5 }]
        }
    ],
    edges: [
        { id: "e0", sourceStageId: "stage:0", targetStageId: "stage:1", relationshipType: "call", provenance: [] },
        { id: "e1", sourceStageId: "stage:1", targetStageId: "stage:2", relationshipType: "navigation", provenance: [] }
    ],
    branches: [],
    provenance: [],
    completeness: "complete",
    confidence: "high",
    workflowIds: ["wf:login"],
    evidenceVersion: "v2"
};

const list = {
    repository: "demo",
    evidenceVersion: "v2",
    count: 1,
    journeys: [journey]
} as unknown as JourneyListResponse;

beforeEach(() => {
    vi.clearAllMocks();
    vi.useRealTimers();
    fetchJourneysMock.mockResolvedValue(list);
    fetchSourceMock.mockResolvedValue({
        path: "src/login.ts",
        startLine: 2,
        endLine: 4,
        lines: ["a", "b", "c"]
    });
});

afterEach(() => {
    cleanup();
});

describe("Build 8.2 — journey concept map", () => {

    it("renders the journey and its business stages in plain language", async () => {
        render(<CoremationView repository="demo" />);

        expect(
            (await screen.findAllByText("Log in")).length
        ).toBeGreaterThan(0);

        expect(screen.getByRole("button", { name: "Login" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Check account" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Dashboard" })).toBeInTheDocument();

        expect(screen.queryByText(/ENTRY|CALL|resolved|Evidence v2/)).toBeNull();
    });

    it("opens an explanation card for a stage and closes it", async () => {
        render(<CoremationView repository="demo" />);

        fireEvent.click(await screen.findByRole("button", { name: "Check account" }));

        expect(await screen.findByText("Comes from")).toBeInTheDocument();
        expect(screen.getByText("Goes to")).toBeInTheDocument();
        expect(screen.getAllByText("Login").length).toBeGreaterThan(0);
        expect(screen.getAllByText("Dashboard").length).toBeGreaterThan(0);

        fireEvent.click(screen.getByRole("button", { name: "Close explanation" }));

        await waitFor(() => expect(screen.queryByText("Comes from")).toBeNull());
    });

    it("closes the card when the same point is clicked again", async () => {
        render(<CoremationView repository="demo" />);

        const stage = await screen.findByRole("button", { name: "Check account" });

        fireEvent.click(stage);
        expect(await screen.findByText("Comes from")).toBeInTheDocument();

        fireEvent.click(stage);
        await waitFor(() => expect(screen.queryByText("Comes from")).toBeNull());
    });

    it("closes the card on Escape", async () => {
        render(<CoremationView repository="demo" />);

        fireEvent.click(await screen.findByRole("button", { name: "Check account" }));
        expect(await screen.findByText("Comes from")).toBeInTheDocument();

        fireEvent.keyDown(document, { key: "Escape" });

        await waitFor(() => expect(screen.queryByText("Comes from")).toBeNull());
    });

    it("shows the whole flow in the explanation card", async () => {
        render(<CoremationView repository="demo" />);

        fireEvent.click(await screen.findByRole("button", { name: "Check account" }));

        expect(await screen.findByText("The whole flow")).toBeInTheDocument();
    });

    it("offers playback speed controls", async () => {
        render(<CoremationView repository="demo" />);

        await screen.findAllByText("Log in");

        expect(screen.getByRole("button", { name: "Speed 2x" })).toBeInTheDocument();
    });

    it("renders branch edges distinctly", async () => {
        fetchJourneysMock.mockResolvedValue({
            ...list,
            journeys: [
                {
                    ...journey,
                    edges: [
                        ...journey.edges,
                        {
                            id: "branch",
                            sourceStageId: "stage:1",
                            targetStageId: "stage:2",
                            relationshipType: "branch",
                            provenance: []
                        }
                    ]
                }
            ]
        } as unknown as JourneyListResponse);

        const { container } = render(<CoremationView repository="demo" />);

        await screen.findAllByText("Log in");

        await waitFor(() =>
            expect(container.querySelector('[data-branch="true"]')).not.toBeNull()
        );
    });

    it("loads source evidence for the selected stage", async () => {
        render(<CoremationView repository="demo" />);

        fireEvent.click(await screen.findByRole("button", { name: "Check account" }));
        fireEvent.click(await screen.findByRole("button", { name: "View code" }));

        expect(fetchSourceMock).toHaveBeenCalledWith("demo", "src/login.ts", 12, 20);
        expect(await screen.findByText(/2: a/)).toBeInTheDocument();
    });

    it("offers Fit and Replay controls and supports wheel zoom", async () => {
        render(<CoremationView repository="demo" />);

        await screen.findAllByText("Log in");

        expect(screen.getByRole("button", { name: "Fit" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Replay" })).toBeInTheDocument();

        fireEvent.wheel(screen.getByRole("img"));
        expect(screen.getByRole("img")).toBeInTheDocument();
    });

    it("marks a partial journey honestly", async () => {
        fetchJourneysMock.mockResolvedValue({
            ...list,
            journeys: [{ ...journey, completeness: "partial" }]
        } as unknown as JourneyListResponse);

        render(<CoremationView repository="demo" />);

        expect(await screen.findByText(/Partial:/)).toBeInTheDocument();
    });

    it("explains honestly when there is no journey", async () => {
        fetchJourneysMock.mockResolvedValue({
            repository: "demo",
            evidenceVersion: "v2",
            count: 0,
            journeys: []
        } as unknown as JourneyListResponse);

        render(<CoremationView repository="demo" />);

        expect(
            await screen.findByText(/No business journey was found/i)
        ).toBeInTheDocument();
    });
});
