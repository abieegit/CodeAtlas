import type { GraphData, GraphNode } from "./types";

export const MAP_LAYERS = [
    { id: "routes", title: "Client routes" },
    { id: "pages", title: "Page views" },
    { id: "components", title: "UI components" },
    { id: "handlers", title: "State and event handlers" },
    { id: "endpoints", title: "API endpoints" },
    { id: "controllers", title: "Controllers and middleware" },
    { id: "services", title: "Services and modules" },
    { id: "data", title: "Data models and storage" }
] as const;

export type MapLayerId = (typeof MAP_LAYERS)[number]["id"];

export interface MapBox {
    id: string;
    layer: MapLayerId;
    label: string;
    kind: string;
    file: string;
    startLine: number;
    endLine: number;
    nodeIds: string[];
}

export interface MapEdge {
    id: string;
    from: string;
    to: string;
}

export interface MapGroup {
    id: string;
    layer: MapLayerId;
    label: string;
    memberIds: string[];
}

export interface ConceptMap {
    layers: Array<{ id: MapLayerId; title: string; boxes: MapBox[] }>;
    edges: MapEdge[];
    incomplete: boolean;
}

export interface FlowStepLike {
    kind: string;
    label: string;
    entityId?: string;
    evidence?: { file: string; startLine: number; endLine: number; symbol: string };
}

const VISIBLE_LIMIT = 8;

const KIND_LAYER: Record<string, MapLayerId> = {
    navigation: "routes",
    page: "pages",
    ui_event: "handlers",
    state: "handlers",
    route: "endpoints",
    middleware: "controllers",
    handler: "controllers",
    service: "services",
    lifecycle: "services",
    database: "data",
    external: "services"
};

/** Layer for a file or symbol, using path and name patterns only. */
export function layerForPath(filePath: string, symbol = ""): MapLayerId {
    const path = filePath.replace(/\\/g, "/").toLowerCase();
    const name = symbol.toLowerCase();

    if (/(^|\/)(pages|views|screens)\//.test(path) || /(page|screen|view)\.(jsx?|tsx?)$/.test(path)) {
        return "pages";
    }
    if (/(^|\/)(components|ui)\//.test(path)) {
        return "components";
    }
    if (
        /(^|\/)(hooks|store|context|handlers)\//.test(path) ||
        /^use[a-z0-9]/.test(name) ||
        /^(handle|on)[a-z0-9]/.test(name)
    ) {
        return "handlers";
    }
    if (/(^|\/)(controllers|middleware)\//.test(path)) {
        return "controllers";
    }
    if (/(^|\/)(models|schemas|entities|repositories|db|database)\//.test(path)) {
        return "data";
    }
    if (/(^|\/)(routes|api)\//.test(path)) {
        return "endpoints";
    }
    if (/(^|\/)router\.(jsx?|tsx?)$/.test(path) || /(^|\/)app\.(jsx?|tsx?)$/.test(path)) {
        return "routes";
    }
    return "services";
}

function boxFromNode(node: GraphNode): MapBox {
    return {
        id: node.id,
        layer: layerForPath(node.filePath, node.name),
        label: node.name,
        kind: node.type,
        file: node.filePath,
        startLine: node.startLine,
        endLine: node.endLine,
        nodeIds: [node.id]
    };
}

function stepBox(step: FlowStepLike, index: number): MapBox | null {
    const layer = KIND_LAYER[step.kind];
    const file = step.evidence?.file;
    if (!layer || !file) {
        return null;
    }
    const symbol = step.evidence?.symbol || step.label;
    return {
        id: step.entityId || `flow:${step.kind}:${file}:${symbol}:${index}`,
        layer,
        label: step.label,
        kind: step.kind,
        file,
        startLine: step.evidence?.startLine ?? 1,
        endLine: step.evidence?.endLine ?? step.evidence?.startLine ?? 1,
        nodeIds: step.entityId ? [step.entityId] : []
    };
}

/**
 * Builds the layered map from the stored graph and stored flow steps.
 * Empty layers are left out. Nothing is re-parsed.
 */
export function buildConceptMap(
    graph: GraphData,
    steps: FlowStepLike[],
    incomplete = false
): ConceptMap {
    const boxes = new Map<string, MapBox>();
    const filesWithSymbols = new Set<string>();

    steps.forEach((step, index) => {
        const box = stepBox(step, index);
        if (!box || boxes.has(box.id)) {
            return;
        }
        boxes.set(box.id, box);
        filesWithSymbols.add(box.file);
    });

    for (const node of graph.nodes) {
        if (node.type === "Repository" || node.type === "Directory" || node.type === "Variable") {
            continue;
        }
        if (node.category && node.category !== "source") {
            continue;
        }
        if (node.inDefaultScope === false) {
            continue;
        }
        if (node.type === "File") {
            continue;
        }
        if (boxes.has(node.id)) {
            const existing = boxes.get(node.id)!;
            existing.nodeIds = [node.id];
            existing.file = node.filePath;
            existing.startLine = node.startLine;
            existing.endLine = node.endLine;
            continue;
        }
        boxes.set(node.id, boxFromNode(node));
        filesWithSymbols.add(node.filePath);
    }

    for (const node of graph.nodes) {
        if (node.type !== "File" || filesWithSymbols.has(node.filePath)) {
            continue;
        }
        if (node.category && node.category !== "source") {
            continue;
        }
        if (node.inDefaultScope === false) {
            continue;
        }
        boxes.set(node.id, {
            ...boxFromNode(node),
            kind: "File"
        });
    }

    const nodeToBox = new Map<string, string>();
    for (const box of boxes.values()) {
        for (const nodeId of box.nodeIds) {
            nodeToBox.set(nodeId, box.id);
        }
        nodeToBox.set(box.id, box.id);
    }

    const fileBoxes = new Map<string, string>();
    for (const box of boxes.values()) {
        if (!fileBoxes.has(box.file)) {
            fileBoxes.set(box.file, box.id);
        }
    }

    const edges: MapEdge[] = [];
    const seen = new Set<string>();
    for (const relationship of graph.relationships) {
        if (relationship.type === "CONTAINS") {
            continue;
        }
        const from = resolveBox(relationship.source, nodeToBox, fileBoxes, graph);
        const to = resolveBox(relationship.target, nodeToBox, fileBoxes, graph);
        if (!from || !to || from === to) {
            continue;
        }
        const id = `${from}->${to}`;
        if (seen.has(id)) {
            continue;
        }
        seen.add(id);
        edges.push({ id, from, to });
    }

    const layers = MAP_LAYERS.map((layer) => ({
        id: layer.id,
        title: layer.title,
        boxes: [...boxes.values()]
            .filter((box) => box.layer === layer.id)
            .sort((left, right) => left.label.localeCompare(right.label))
    })).filter((layer) => layer.boxes.length > 0);

    return { layers, edges, incomplete };
}

function resolveBox(
    nodeId: string,
    nodeToBox: Map<string, string>,
    fileBoxes: Map<string, string>,
    graph: GraphData
): string | null {
    const direct = nodeToBox.get(nodeId);
    if (direct) {
        return direct;
    }
    const node = graph.nodes.find((item) => item.id === nodeId);
    if (!node) {
        return null;
    }
    return fileBoxes.get(node.filePath) ?? null;
}

/** Collapses a long layer into a few boxes plus one group box. */
export function visibleBoxes(
    boxes: MapBox[],
    expanded: boolean
): { boxes: MapBox[]; group: MapGroup | null } {
    if (expanded || boxes.length <= VISIBLE_LIMIT) {
        return { boxes, group: null };
    }
    const shown = boxes.slice(0, VISIBLE_LIMIT - 1);
    const hidden = boxes.slice(VISIBLE_LIMIT - 1);
    const files = new Set(hidden.map((box) => box.file)).size;
    return {
        boxes: shown,
        group: {
            id: `group:${hidden[0].layer}`,
            layer: hidden[0].layer,
            label: `+${hidden.length} ${files === hidden.length ? "files" : "items"}`,
            memberIds: hidden.map((box) => box.id)
        }
    };
}

export function relationsFor(
    box: MapBox,
    graph: GraphData
): { uses: string[]; usedBy: string[] } {
    const ids = new Set(box.nodeIds.length > 0 ? box.nodeIds : [box.id]);
    const names = new Map(graph.nodes.map((node) => [node.id, node.name]));
    const uses = new Set<string>();
    const usedBy = new Set<string>();

    for (const relationship of graph.relationships) {
        if (relationship.type === "CONTAINS") {
            continue;
        }
        if (ids.has(relationship.source)) {
            uses.add(names.get(relationship.target) ?? relationship.target);
        }
        if (ids.has(relationship.target)) {
            usedBy.add(names.get(relationship.source) ?? relationship.source);
        }
    }

    return { uses: [...uses].sort(), usedBy: [...usedBy].sort() };
}

export function connectedBoxIds(selectedId: string, edges: MapEdge[]): Set<string> {
    const connected = new Set<string>([selectedId]);
    for (const edge of edges) {
        if (edge.from === selectedId || edge.to === selectedId) {
            connected.add(edge.from);
            connected.add(edge.to);
        }
    }
    return connected;
}
