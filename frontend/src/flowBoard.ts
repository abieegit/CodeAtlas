export const LANES = [
    { id: "page", title: "Pages" },
    { id: "route", title: "Routes" },
    { id: "service", title: "Services" },
    { id: "data", title: "Database" },
    { id: "external", title: "Notifications and external" }
] as const;

export type LaneId = (typeof LANES)[number]["id"];

export interface BoardStep {
    id: string;
    kind: string;
    lane: LaneId;
    label: string;
    entityId: string;
    origin: "static" | "heuristic" | "llm";
    groupId?: string;
    evidence: { file: string; startLine: number; endLine: number; symbol: string };
}

export interface BoardEdge {
    id: string;
    from: string;
    to: string;
    label: string;
}

export interface BoardGroup {
    id: string;
    label: string;
    stepIds: string[];
}

export interface BoardGap {
    afterStep: string;
    reason: string;
}

export interface BoardItem {
    id: string;
    lane: LaneId;
    label: string;
    gap: boolean;
    step?: BoardStep;
}

export function laneIndex(lane: string): number {
    const index = LANES.findIndex((item) => item.id === lane);
    return index < 0 ? 0 : index;
}

export function visibleItems(
    steps: BoardStep[],
    groups: BoardGroup[],
    gaps: BoardGap[],
    expanded: ReadonlySet<string>
): BoardItem[] {
    const items: BoardItem[] = [];
    const seen = new Set<string>();
    for (const step of steps) {
        const group = groups.find((item) => item.id === step.groupId);
        if (group && !expanded.has(group.id)) {
            if (!seen.has(group.id)) {
                seen.add(group.id);
                items.push({
                    id: group.id,
                    lane: step.lane,
                    label: group.label,
                    gap: false
                });
            }
        } else {
            items.push({ id: step.id, lane: step.lane, label: step.label, gap: false, step });
        }
        for (const gap of gaps.filter((item) => item.afterStep === step.id)) {
            items.push({
                id: `gap:${step.id}:${gap.reason}`,
                lane: step.lane,
                label: gap.reason,
                gap: true
            });
        }
    }
    return items;
}

function memberIds(item: BoardItem, groups: BoardGroup[]): Set<string> {
    const group = groups.find((entry) => entry.id === item.id);
    return new Set(group ? group.stepIds : [item.id]);
}

export function labelBetween(
    previous: BoardItem,
    current: BoardItem,
    edges: BoardEdge[],
    groups: BoardGroup[]
): string {
    if (current.gap) {
        return current.label;
    }
    const fromIds = memberIds(previous, groups);
    const toIds = memberIds(current, groups);
    const edge = edges.find((entry) => fromIds.has(entry.from) && toIds.has(entry.to));
    if (edge?.label) {
        return edge.label;
    }
    return current.step?.label || current.label;
}

export function moveIndex(index: number, count: number, direction: -1 | 1): number {
    if (count === 0) {
        return 0;
    }
    return (index + direction + count) % count;
}
