import { describe, expect, it } from "vitest";

import {
    buildVerdict,
    keepKnownIds,
    keepNewFiles,
    scrubMarkdown,
    traceImpact
} from "../services/impact/impact.engine";
import { GraphData } from "../models/graph.types";

const graph: GraphData = {
    nodes: [
        {
            id: "function:src/orders.ts:payOrder",
            type: "Function",
            name: "payOrder",
            filePath: "src/orders.ts",
            startLine: 4,
            endLine: 10
        },
        {
            id: "function:src/mail.ts:sendMail",
            type: "Function",
            name: "sendMail",
            filePath: "src/mail.ts",
            startLine: 2,
            endLine: 6
        },
        {
            id: "file:src/orders.ts",
            type: "File",
            name: "orders.ts",
            filePath: "src/orders.ts",
            startLine: 1,
            endLine: 20
        }
    ],
    relationships: [
        {
            source: "function:src/orders.ts:payOrder",
            target: "function:src/mail.ts:sendMail",
            type: "CALLS"
        }
    ]
};

describe("change impact engine", () => {
    it("drops a starting point that is not in the repo", () => {
        expect(keepKnownIds(["function:src/orders.ts:payOrder", "invented"], [
            { id: "function:src/orders.ts:payOrder", label: "payOrder", file: "src/orders.ts", kind: "Function" }
        ])).toEqual(["function:src/orders.ts:payOrder"]);
    });

    it("marks a real caller connection as affected", () => {
        const hits = traceImpact(graph, [], ["function:src/orders.ts:payOrder"]);
        expect(hits.map((hit) => hit.id)).toContain("function:src/mail.ts:sendMail");
    });

    it("keeps a suggested file only when it does not already exist", () => {
        expect(keepNewFiles([
            { path: "src/orders.ts", layer: "services", reason: "exists" },
            { path: "src/notify.ts", layer: "services", reason: "new" }
        ], graph).map((file) => file.path)).toEqual(["src/notify.ts"]);
    });

    it("shows the time formula and removes an unknown file name", () => {
        const verdict = buildVerdict([], [], false, 1);
        expect(verdict.formula).toContain("0.5 hour per affected file");
        expect(scrubMarkdown("Edit src/missing.ts", graph, [])).toContain("removed: not in this repo");
    });
});
