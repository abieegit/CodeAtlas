import { describe, expect, it, vi } from "vitest";

import { env } from "../config/env";
import { LlmDisabled, chatComplete } from "../services/analysis/llm.client";
import {
    clearReportCache,
    generateRepositoryReport
} from "../services/analysis/report.service";
import {
    clearSummaryCache,
    summarizeFunction
} from "../services/analysis/function-summary.service";

import type { GraphData } from "../models/graph.types";

vi.mock("../services/graph.service", () => ({
    fetchFunctionContext: vi.fn(async () => ({
        node: {
            id: "function:src/app.ts:run",
            type: "Function",
            name: "runAnalysis",
            filePath: "src/app.ts",
            startLine: 2,
            endLine: 8,
            sourceSnippet: "function runAnalysis() { return 1; }"
        },
        callers: [],
        callees: []
    }))
}));

const graph: GraphData = {
    nodes: [
        {
            id: "file:src/a.ts",
            type: "File",
            name: "a.ts",
            filePath: "src/a.ts",
            startLine: 1,
            endLine: 4
        }
    ],
    relationships: []
};

describe("LLM_DISABLED", () => {
    it("throws before any network call even when a key is set", async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal("fetch", fetchMock);
        env.llm.key = "present-but-must-not-be-sent";

        await expect(chatComplete([{ role: "user", content: "hi" }])).rejects.toBeInstanceOf(
            LlmDisabled
        );
        expect(fetchMock).not.toHaveBeenCalled();
        vi.unstubAllGlobals();
    });

    it("returns a digest report without calling the model", async () => {
        clearReportCache();
        const fetchMock = vi.fn();
        vi.stubGlobal("fetch", fetchMock);

        const report = await generateRepositoryReport("demo", graph, "demo");

        expect(fetchMock).not.toHaveBeenCalled();
        expect(report.model).toBe("deterministic");
        expect(report.summary).toContain("1 files");
        expect(report.scalability.score).toBe(0);
        vi.unstubAllGlobals();
        clearReportCache();
    });

    it("returns a name-and-file summary without calling the model", async () => {
        clearSummaryCache();
        const fetchMock = vi.fn();
        vi.stubGlobal("fetch", fetchMock);

        const summary = await summarizeFunction("demo", "function:src/app.ts:run");

        expect(fetchMock).not.toHaveBeenCalled();
        expect(summary.summary).toBe("runAnalysis in src/app.ts.");
        vi.unstubAllGlobals();
        clearSummaryCache();
    });
});
