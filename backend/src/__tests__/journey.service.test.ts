import { describe, expect, it } from "vitest";

import * as path from "path";

import { analyzeRepository } from "../services/analysis.service";
import { buildJourneys } from "../services/workflow/journey.service";
import { validateJourney } from "../services/workflow/journey-validation";

import type { Journey } from "../services/workflow/journey.types";

const fixturesRoot = path.resolve(process.cwd(), "src", "test-fixtures");

describe("Build 8.2 — journey intelligence", () => {

    const graph = analyzeRepository(
        path.join(fixturesRoot, "boundaries"),
        "boundaries"
    );
    const journeys = buildJourneys("boundaries", graph);

    it("reconstructs at least one multi-stage journey", () => {
        expect(journeys.length).toBeGreaterThan(0);
        expect(journeys.some((journey) => journey.stages.length >= 2)).toBe(true);
    });

    it("does not turn a call chain into a long helper map", () => {
        expect(journeys.length).toBeLessThanOrEqual(5);
        for (const journey of journeys) {
            expect(journey.stages.length).toBeGreaterThanOrEqual(2);
            expect(journey.stages.length).toBeLessThanOrEqual(6);
        }
    });

    it("gives every stage source evidence", () => {
        for (const journey of journeys) {
            for (const stage of journey.stages) {
                expect(stage.sourceReferences.length).toBeGreaterThan(0);
                expect(stage.evidenceRefs.length).toBeGreaterThan(0);
                expect(stage.label.length).toBeGreaterThan(0);
            }
        }
    });

    it("only draws edges between existing stages", () => {
        for (const journey of journeys) {
            const ids = new Set(journey.stages.map((stage) => stage.id));
            for (const edge of journey.edges) {
                expect(ids.has(edge.sourceStageId)).toBe(true);
                expect(ids.has(edge.targetStageId)).toBe(true);
            }
        }
    });

    it("marks completeness explicitly", () => {
        for (const journey of journeys) {
            expect(["complete", "partial"]).toContain(journey.completeness);
        }
    });
});

describe("Build 8.2 — journey evidence validation", () => {

    function journey(overrides: Partial<Journey> = {}): Journey {
        return {
            id: "journey:x",
            repository: "demo",
            title: "X",
            description: "",
            stages: [
                {
                    id: "stage:0",
                    label: "Does something",
                    description: "",
                    category: "processing",
                    evidenceRefs: [
                        { kind: "entity", id: "function:a.ts:run", filePath: "a.ts", line: 1 }
                    ],
                    sourceReferences: [{ filePath: "a.ts", startLine: 1, endLine: 2 }]
                }
            ],
            edges: [],
            branches: [],
            provenance: [],
            completeness: "complete",
            confidence: "medium",
            workflowIds: ["wf"],
            evidenceVersion: "v2",
            ...overrides
        };
    }

    it("keeps stages whose entities exist", () => {
        const result = validateJourney(
            journey(),
            new Set(["function:a.ts:run"]),
            new Set(["a.ts"])
        );

        expect(result.valid).toBe(true);
        expect(result.journey.completeness).toBe("complete");
    });

    it("drops a stage whose entity is not in the graph and marks the journey partial", () => {
        const result = validateJourney(journey(), new Set(), new Set());

        expect(result.valid).toBe(false);
        expect(result.droppedStages).toBe(1);
    });

    it("drops edges that reference dropped stages", () => {
        const result = validateJourney(
            journey({
                stages: [
                    {
                        id: "stage:0",
                        label: "A",
                        description: "",
                        category: "processing",
                        evidenceRefs: [
                            { kind: "entity", id: "function:a.ts:run", filePath: "a.ts", line: 1 }
                        ],
                        sourceReferences: [{ filePath: "a.ts", startLine: 1, endLine: 2 }]
                    },
                    {
                        id: "stage:1",
                        label: "B",
                        description: "",
                        category: "data",
                        evidenceRefs: [
                            { kind: "entity", id: "function:missing.ts:save", filePath: "missing.ts", line: 1 }
                        ],
                        sourceReferences: [{ filePath: "missing.ts", startLine: 1, endLine: 2 }]
                    }
                ],
                edges: [
                    {
                        id: "e1",
                        sourceStageId: "stage:0",
                        targetStageId: "stage:1",
                        relationshipType: "call",
                        provenance: []
                    }
                ]
            }),
            new Set(["function:a.ts:run"]),
            new Set(["a.ts", "missing.ts"])
        );

        expect(result.journey.stages).toHaveLength(1);
        expect(result.journey.edges).toHaveLength(0);
        expect(result.droppedEdges).toBe(1);
        expect(result.journey.completeness).toBe("partial");
    });
});
