import { GraphData, GraphNode } from "../../models/graph.types";

/*
 * Build 8.3 — frontend route table.
 *
 * Maps a URL path (from `<Route path>` / `createBrowserRouter`) to the page
 * entity that path renders, using only entities that already exist in the
 * graph. This is the missing link that lets `navigate("/dashboard")` connect
 * to the Dashboard component, so a journey can span several pages with real
 * evidence instead of guessing.
 */

export interface RouteTable {
    byPath: Map<string, string>;
    byShape: Map<string, string>;
    pathByEntity: Map<string, string>;
}

export function normalizePath(path: string): string {

    const trimmed = (path ?? "").trim();

    if (trimmed === "") {
        return "/";
    }

    const withoutQuery = trimmed.split("?")[0];
    const withLeading = withoutQuery.startsWith("/")
        ? withoutQuery
        : `/${withoutQuery}`;
    const collapsed = withLeading.replace(/\/+$/, "");

    return collapsed === "" ? "/" : collapsed;
}

/*
 * A shape replaces the parts that are not literal — `:id`, `*`, numeric ids
 * and UUIDs — with `*`. `/product/42` and `/product/:id` share the shape
 * `/product/*`, so a concrete navigation target can find its route.
 */
export function pathShape(path: string): string {

    const normalized = normalizePath(path);

    if (normalized === "/") {
        return "/";
    }

    const segments = normalized
        .split("/")
        .filter(Boolean)
        .map((segment) => {
            if (
                segment.startsWith(":") ||
                segment === "*" ||
                segment.includes("${")
            ) {
                return "*";
            }
            /* Next.js dynamic segments: [id], [...slug], [[...slug]] */
            if (/^\[.*\]$/.test(segment)) {
                return "*";
            }
            if (/^\d+$/.test(segment)) {
                return "*";
            }
            if (
                /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
                    segment
                )
            ) {
                return "*";
            }
            return segment;
        });

    return `/${segments.join("/")}`;
}

function basenameWithoutExtension(filePath: string): string {
    const base = filePath.split("/").pop() ?? filePath;
    return base.replace(/\.[^.]+$/, "");
}

/**
 * Resolve a JSX component name (as written in `element={<Page/>}`) to a real
 * entity. Same-file first, then a unique repository-wide match; anything
 * ambiguous is left unresolved rather than guessed.
 */
function resolveComponentEntity(
    nodeIds: Set<string>,
    functionsByName: Map<string, string[]>,
    filesByName: Map<string, string[]>,
    componentName: string,
    filePath: string
): string | null {

    const sameFile = `function:${filePath}:${componentName}`;

    if (nodeIds.has(sameFile)) {
        return sameFile;
    }

    const functions = functionsByName.get(componentName) ?? [];

    if (functions.length === 1) {
        return functions[0];
    }

    const files = filesByName.get(componentName) ?? [];

    if (files.length === 1) {
        return files[0];
    }

    return null;
}

export function buildRouteTable(graph: GraphData): RouteTable {

    const nodeIds = new Set<string>();
    const functionsByName = new Map<string, string[]>();
    const filesByName = new Map<string, string[]>();

    for (const node of graph.nodes) {

        nodeIds.add(node.id);

        if (node.type === "Function" || node.type === "Method") {
            functionsByName.set(node.name, [
                ...(functionsByName.get(node.name) ?? []),
                node.id
            ]);
        }

        if (node.type === "File") {
            const base = basenameWithoutExtension(node.filePath);
            filesByName.set(base, [
                ...(filesByName.get(base) ?? []),
                `file:${node.filePath}`
            ]);
        }
    }

    const byPath = new Map<string, string>();
    const byShape = new Map<string, string>();
    const pathByEntity = new Map<string, string>();

    for (const node of graph.nodes) {

        if (node.type !== "File" || !node.workflowEvidence) {
            continue;
        }

        for (const navigation of node.workflowEvidence.navigations ?? []) {

            if (navigation.kind !== "route-def" || !navigation.componentName) {
                continue;
            }

            const entity = resolveComponentEntity(
                nodeIds,
                functionsByName,
                filesByName,
                navigation.componentName,
                navigation.filePath
            );

            if (!entity) {
                continue;
            }

            const path = normalizePath(navigation.targetPath);

            if (!byPath.has(path)) {
                byPath.set(path, entity);
            }

            const shape = pathShape(path);

            if (!byShape.has(shape)) {
                byShape.set(shape, entity);
            }

            if (!pathByEntity.has(entity)) {
                pathByEntity.set(entity, path);
            }
        }
    }

    /*
     * Build 8.4 — Next.js App Router (`app/.../page.tsx`) and Pages Router
     * (`pages/.../*.tsx`) file-based routes. Only added if not already mapped
     * by an explicit `<Route>` definition.
     */
    for (const node of graph.nodes) {
        if (node.type !== "File") {
            continue;
        }

        const nextPath = nextjsRouteFromFilePath(node.filePath);
        if (!nextPath) {
            continue;
        }

        const entity = `file:${node.filePath}`;
        const normalized = normalizePath(nextPath);
        const shape = pathShape(normalized);

        if (!byPath.has(normalized)) {
            byPath.set(normalized, entity);
        }
        if (!byShape.has(shape)) {
            byShape.set(shape, entity);
        }
        if (!pathByEntity.has(entity)) {
            pathByEntity.set(entity, normalized);
        }
    }

    return { byPath, byShape, pathByEntity };
}

function nextjsRouteFromFilePath(filePath: string): string | null {
    const clean = filePath.replace(/\\/g, "/");

    const appMatch = /(?:^|\/)(?:src\/)?app\/(.+\/)?page\.(?:tsx?|jsx?)$/i.exec(clean);
    if (appMatch) {
        const rawDir = (appMatch[1] ?? "").replace(/\/+$/, "");
        const segments = rawDir
            .split("/")
            .filter(Boolean)
            /* Strip Next.js route groups like (auth) or (marketing) */
            .filter((seg) => !/^\([^)]+\)$/.test(seg));
        return segments.length === 0 ? "/" : `/${segments.join("/")}`;
    }

    const pagesMatch = /(?:^|\/)(?:src\/)?pages\/(.+)\.(?:tsx?|jsx?)$/i.exec(clean);
    if (pagesMatch) {
        const raw = pagesMatch[1];
        if (
            raw.startsWith("api/") ||
            raw === "api" ||
            /^_(?:app|document|error)$/i.test(raw)
        ) {
            return null;
        }
        const withoutIndex = raw.replace(/(?:^|\/)index$/i, "");
        return withoutIndex === "" ? "/" : `/${withoutIndex}`;
    }

    return null;
}

/** Resolve a concrete navigation target path to the page entity it renders. */
export function resolvePathToEntity(
    table: RouteTable,
    path: string | undefined
): string | null {

    if (!path) {
        return null;
    }

    const normalized = normalizePath(path);

    return (
        table.byPath.get(normalized) ??
        table.byShape.get(pathShape(normalized)) ??
        null
    );
}

export function entityPath(table: RouteTable, entityId: string): string | null {
    return table.pathByEntity.get(entityId) ?? null;
}

export function componentNode(
    graph: GraphData,
    entityId: string
): GraphNode | undefined {
    return graph.nodes.find((node) => node.id === entityId);
}
