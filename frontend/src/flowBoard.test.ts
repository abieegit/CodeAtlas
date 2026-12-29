import { describe, expect, it } from "vitest";

import { labelBetween, laneIndex, moveIndex, visibleItems, type BoardStep } from "./flowBoard";

const step = (id: string, lane: BoardStep["lane"], groupId?: string): BoardStep => ({
    id,
    kind: lane === "data" ? "database" : "service",
    lane,
    label: id,
    entityId: id,
    origin: "static",
    groupId,
    evidence: { file: "a.ts", startLine: 1, endLine: 2, symbol: id }
});

describe("flow board layout", () => {
    it("places lanes in column order", () => {
        expect(laneIndex("page")).toBe(0);
        expect(laneIndex("route")).toBe(1);
        expect(laneIndex("service")).toBe(2);
        expect(laneIndex("data")).toBe(3);
        expect(laneIndex("external")).toBe(4);
    });

    it("collapses helper groups until they are expanded", () => {
        const steps = [step("a", "service", "g"), step("b", "service", "g"), step("c", "data")];
        const groups = [{ id: "g", label: "2 helper functions", stepIds: ["a", "b"] }];
        const collapsed = visibleItems(steps, groups, [], new Set());
        expect(collapsed.map((item) => item.label)).toEqual(["2 helper functions", "c"]);
        const open = visibleItems(steps, groups, [{ afterStep: "c", reason: "handler not resolved" }], new Set(["g"]));
        expect(open.map((item) => item.id)).toEqual(["a", "b", "c", "gap:c:handler not resolved"]);
    });

    it("labels an arrow from the stored edge", () => {
        const previous = { id: "a", lane: "page" as const, label: "submit", gap: false, step: step("a", "page") };
        const current = { id: "b", lane: "route" as const, label: "POST /orders", gap: false, step: step("b", "route") };
        expect(labelBetween(previous, current, [{ id: "e", from: "a", to: "b", label: "POST /orders" }], [])).toBe("POST /orders");
    });

    it("steps playback around the path", () => {
        expect(moveIndex(0, 3, 1)).toBe(1);
        expect(moveIndex(2, 3, 1)).toBe(0);
        expect(moveIndex(0, 3, -1)).toBe(2);
    });
});