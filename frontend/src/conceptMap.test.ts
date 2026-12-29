import { describe, expect, it } from "vitest";

import { buildConceptMap, relationsFor, visibleBoxes } from "./conceptMap";
import type { GraphData } from "./types";

const graph: GraphData = {
    nodes: [
        {
            id: "function:src/pages/Home.tsx:Home",
            type: "Function",
            name: "Home",
            filePath: "src/pages/Home.tsx",
            startLine: 1,
            endLine: 8
        },
        {
            id: "function:src/api/orders.ts:listOrders",
            type: "Function",
            name: "listOrders",
            filePath: "src/api/orders.ts",
            startLine: 4,
            endLine: 12
        }
    ],
    relationships: [
        {
            source: "function:src/pages/Home.tsx:Home",
            target: "function:src/api/orders.ts:listOrders",
            type: "CALLS"
        }
    ]
};

describe("concept map", () => {
    it("keeps only layers that have boxes and records the real call", () => {
        const map = buildConceptMap(graph, []);
        expect(map.layers.map((layer) => layer.id)).toEqual(["pages", "endpoints"]);
        expect(map.edges).toEqual([
            {
                id: "function:src/pages/Home.tsx:Home->function:src/api/orders.ts:listOrders",
                from: "function:src/pages/Home.tsx:Home",
                to: "function:src/api/orders.ts:listOrders"
            }
        ]);
    });

    it("groups a long layer until it is opened", () => {
        const boxes = Array.from({ length: 10 }, (_, index) => ({
            id: `file-${index}`,
            layer: "services" as const,
            label: `file-${index}`,
            kind: "File",
            file: `src/file-${index}.ts`,
            startLine: 1,
            endLine: 2,
            nodeIds: []
        }));
        const collapsed = visibleBoxes(boxes, false);
        expect(collapsed.group?.label).toBe("+3 files");
        expect(visibleBoxes(boxes, true).group).toBeNull();
    });

    it("lists what a box uses and what uses it", () => {
        const map = buildConceptMap(graph, []);
        const home = map.layers[0].boxes[0];
        expect(relationsFor(home, graph)).toEqual({
            uses: ["listOrders"],
            usedBy: []
        });
    });
});
