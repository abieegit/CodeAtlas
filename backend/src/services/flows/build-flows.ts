import { createHash } from "crypto";

import { Flow, flowSchema } from "../../contracts/flow.contract";
import {
    DbOperationEvidence,
    GraphData,
    GraphNode,
    RequestEvidence,
    RouteEvidence,
    RouteMountEvidence
} from "../../models/graph.types";
import { withMounts } from "../workflow/route-matching";

const LANES = {
    ui_event: "page",
    page: "page",
    navigation: "page",
    state: "page",
    route: "route",
    middleware: "route",
    handler: "route",
    service: "service",
    lifecycle: "service",
    database: "data",
    external: "external"
} as const;

const HELPERS = /^(format|clsx|cn|log|logger)$/i;
const NOISE_TITLE = /^(on|handle|toggle|set|use)[A-Z]|inline|\bL1\b|\bL2\b|\bts\b|\bjs\b|\bgap\b/;
const LOW_VALUE = /log ?out|sign ?out|contact|theme/i;

export interface FlowBuildResult {
    flows: Flow[];
    hidden: number;
    totalRoots: number;
    stack: string[];
    unsupportedReason: string | null;
    evidenceFailures: number;
}

interface Draft {
    entryId: string;
    entryFile: string;
    entrySymbol: string;
    entryKind: string;
    route: string;
    db: string[];
    external: string[];
    navigation: string;
    steps: Flow["steps"];
    edges: Flow["edges"];
    gaps: Flow["gaps"];
    triggers: string[];
}

function stableId(entryId: string, route: string): string {
    return createHash("sha256").update(`${entryId}|${route}`).digest("hex").slice(0, 16);
}

function evidenceOf(node: GraphNode | undefined, file: string, symbol: string) {
    if (!node || !node.filePath || !node.startLine || !node.endLine) {
        return null;
    }
    return {
        file: node.filePath || file,
        startLine: node.startLine,
        endLine: node.endLine,
        symbol
    };
}

function normaliseRoute(method: string, url: string): string {
    const path = url.split("?")[0].split("#")[0].replace(/\/+$/, "") || "/";
    const folded = path
        .replace(/\/\d+(?=\/|$)/g, "/:param")
        .replace(/\/:[^/]+/g, "/:param")
        .replace(/\/\*(?=\/|$)/g, "/:param");
    return `${method.toUpperCase()} ${folded}`;
}

function matchRoute(key: string, routes: Map<string, RouteEvidence>): RouteEvidence | undefined {
    const exact = routes.get(key);
    if (exact) {
        return exact;
    }
    const [method, path] = key.split(" ");
    const requestParts = (path ?? "").split("/").filter(Boolean);
    for (const [routeKey, route] of routes) {
        const [routeMethod, routePath] = routeKey.split(" ");
        if (routeMethod !== method) {
            continue;
        }
        const routeParts = (routePath ?? "").split("/").filter(Boolean);
        if (routeParts.length !== requestParts.length) {
            continue;
        }
        const matched = routeParts.every((part, index) =>
            part === ":param" || requestParts[index] === ":param" || part === requestParts[index]
        );
        if (matched) {
            return route;
        }
    }
    return undefined;
}

export function buildFlows(graph: GraphData): FlowBuildResult {
    const nodes = new Map((graph.nodes ?? []).map((node) => [node.id, node]));
    const calls = new Map<string, string[]>();
    for (const relationship of graph.relationships ?? []) {
        if (relationship.type !== "CALLS" || !relationship.source || !relationship.target) {
            continue;
        }
        const list = calls.get(relationship.source) ?? [];
        if (!list.includes(relationship.target)) {
            list.push(relationship.target);
        }
        calls.set(relationship.source, list);
    }

    const routes: RouteEvidence[] = [];
    const requests: RequestEvidence[] = [];
    const databases: DbOperationEvidence[] = [];
    const externals: Array<{ packageName: string; callerId: string | null; filePath: string; line: number; method: string }> = [];
    const navigations: Array<{ targetPath: string; targetStatic: boolean; callerId: string | null; filePath: string; line: number; kind: string }> = [];
    const pages = new Set<string>();
    const stack = new Set<string>();
    const mounts: RouteMountEvidence[] = [];
    let evidenceFailures = 0;

    for (const node of graph.nodes ?? []) {
        mounts.push(...(node.workflowEvidence?.mounts ?? []));
    }

    for (const node of graph.nodes ?? []) {
        const evidence = node.workflowEvidence;
        if (!evidence) {
            continue;
        }
        routes.push(...withMounts(evidence.routes ?? [], node.filePath, mounts));
        requests.push(...(evidence.requests ?? []));
        databases.push(...(evidence.dbOperations ?? []));
        externals.push(...(evidence.externalCalls ?? []));
        navigations.push(...(evidence.navigations ?? []));
        for (const name of evidence.packages ?? evidence.external ?? []) {
            stack.add(name);
        }
        for (const item of evidence.navigations ?? []) {
            if (item.kind === "route-def" && item.targetPath) {
                pages.add(normaliseRoute("GET", item.targetPath).split(" ")[1]);
            }
        }
    }

    const routeByKey = new Map<string, RouteEvidence>();
    for (const route of routes) {
        routeByKey.set(normaliseRoute(route.method, route.fullPath || route.path), route);
    }

    if (routes.length === 0 && requests.length === 0 && (graph.nodes ?? []).every((node) => !node.workflowEvidence?.uiEvents?.length)) {
        const detected = [...stack].sort().join(", ") || "unknown";
        return {
            flows: [],
            hidden: 0,
            totalRoots: 0,
            stack: [...stack].sort(),
            unsupportedReason: `Detected: ${detected}. No supported entry points were found.`,
            evidenceFailures
        };
    }

    const roots: Array<{ id: string; file: string; symbol: string; kind: string; trigger: string }> = [];
    for (const node of graph.nodes ?? []) {
        for (const event of node.workflowEvidence?.uiEvents ?? []) {
            if (!event.handlerId) {
                continue;
            }
            roots.push({
                id: event.handlerId,
                file: event.filePath,
                symbol: event.handlerName ?? event.componentName ?? "action",
                kind: "ui_event",
                trigger: event.handler
            });
        }
    }
    for (const route of routes) {
        if (!route.handlerId) {
            continue;
        }
        roots.push({
            id: route.handlerId,
            file: route.handlerId.split(":")[1] ?? "",
            symbol: route.handler || "handler",
            kind: "handler",
            trigger: normaliseRoute(route.method, route.fullPath || route.path)
        });
    }
    const rooted = new Set(roots.map((root) => root.id));
    for (const request of requests) {
        if (!request.callerId || rooted.has(request.callerId)) {
            continue;
        }
        const node = nodes.get(request.callerId);
        roots.push({
            id: request.callerId,
            file: node?.filePath ?? "",
            symbol: node?.name ?? "load",
            kind: "ui_event",
            trigger: "page load"
        });
        rooted.add(request.callerId);
    }

    const totalRoots = roots.length;
    let hidden = 0;
    const drafts: Draft[] = [];

    for (const root of roots) {
        const visited = new Set<string>();
        const draft = trace(root, nodes, calls, routeByKey, requests, databases, externals, navigations, pages, visited);
        evidenceFailures += draft.dropped;
        if (draft.noise || draft.steps.length === 0) {
            hidden += 1;
            continue;
        }
        drafts.push(draft.draft);
    }

    const merged = mergeDrafts(drafts);
    const named = merged.map(nameDraft).filter((flow): flow is Flow => flow !== null);
    hidden += merged.length - named.length;

    named.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
    let mainSeen = 0;
    for (const flow of named) {
        const outcomeLayer = flow.layers.some((lane) => lane === "route" || lane === "data" || lane === "external" || flow.steps.some((step) => step.kind === "navigation"));
        const qualifies = outcomeLayer && flow.layers.length >= 2 && (flow.score >= 6 || flow.layers.length >= 3) && flow.group !== "Other flows";
        if (qualifies && mainSeen < 25 && flow.group !== "Backend flows") {
            flow.group = "Main flows";
            mainSeen += 1;
        } else if (flow.group !== "Backend flows") {
            flow.group = "Other flows";
        }
    }
    if (mainSeen === 0) {
        const fallback = named.find((flow) =>
            flow.group !== "Backend flows"
            && flow.layers.length >= 2
            && flow.steps.some((step) =>
                step.kind === "route"
                || step.kind === "database"
                || step.kind === "external"
                || step.kind === "navigation"
            )
        );
        if (fallback) {
            fallback.group = "Main flows";
        }
    }

    return {
        flows: named,
        hidden,
        totalRoots,
        stack: [...stack].sort(),
        unsupportedReason: null,
        evidenceFailures
    };
}

function trace(
    root: { id: string; file: string; symbol: string; kind: string; trigger: string },
    nodes: Map<string, GraphNode>,
    calls: Map<string, string[]>,
    routes: Map<string, RouteEvidence>,
    requests: RequestEvidence[],
    databases: DbOperationEvidence[],
    externals: Array<{ packageName: string; callerId: string | null; filePath: string; line: number; method: string }>,
    navigations: Array<{ targetPath: string; targetStatic: boolean; callerId: string | null; filePath: string; line: number; kind: string }>,
    pages: Set<string>,
    visited: Set<string>
): { draft: Draft; noise: boolean; dropped: number; steps: Flow["steps"] } {
    const steps: Flow["steps"] = [];
    const edges: Flow["edges"] = [];
    const gaps: Flow["gaps"] = [];
    let dropped = 0;
    const queue = [root.id];
    let depth = 0;
    const matchedRoutes: string[] = [];
    const dbNames: string[] = [];
    const externalNames: string[] = [];
    let navigation = "";

    while (queue.length > 0 && depth < 12) {
        const id = queue.shift()!;
        if (visited.has(id)) {
            continue;
        }
        visited.add(id);
        depth += 1;
        const node = nodes.get(id);
        const symbol = node?.name ?? id.split(":").pop() ?? "step";
        const evidence = evidenceOf(node, root.file, symbol);
        if (!evidence) {
            dropped += 1;
            continue;
        }
        const kind = steps.length === 0 ? (root.kind === "handler" ? "handler" : "ui_event") : "service";
        const stepId = `${id}:${steps.length}`;
        steps.push({
            id: stepId,
            kind,
            lane: LANES[kind],
            label: symbol,
            entityId: id,
            evidence,
            origin: "static",
            confidence: 1
        });

        for (const request of requests.filter((item) => item.callerId === id)) {
            if (!request.url) {
                gaps.push({ afterStep: stepId, reason: "URL built at runtime", candidates: [] });
                continue;
            }
            const key = normaliseRoute(request.method, request.url);
            const route = matchRoute(key, routes);
            if (!route?.handlerId) {
                gaps.push({ afterStep: stepId, reason: "handler not resolved", candidates: [key] });
                continue;
            }
            matchedRoutes.push(key);
            const routeNode = nodes.get(route.handlerId);
            const routeEvidence = evidenceOf(routeNode, route.handlerId.split(":")[1] ?? "", route.handler || "handler");
            if (!routeEvidence) {
                dropped += 1;
                continue;
            }
            const routeStep = `${route.handlerId}:route`;
            steps.push({
                id: routeStep,
                kind: "route",
                lane: "route",
                label: key,
                entityId: route.handlerId,
                evidence: routeEvidence,
                origin: "static",
                confidence: 1
            });
            edges.push({ id: `${stepId}->${routeStep}`, from: stepId, to: routeStep, kind: "http", label: key });
            if (!visited.has(route.handlerId)) {
                queue.push(route.handlerId);
            }
        }

        for (const operation of databases.filter((item) => item.callerId === id)) {
            const model = operation.model ?? "table";
            dbNames.push(model);
            steps.push({
                id: `db:${model}:${operation.line}`,
                kind: "database",
                lane: "data",
                label: `${operation.method} ${model}`,
                entityId: id,
                evidence,
                origin: operation.modelResolved ? "static" : "heuristic",
                confidence: operation.modelResolved ? 1 : 0.6
            });
        }
        for (const call of externals.filter((item) => item.callerId === id)) {
            externalNames.push(call.packageName);
            steps.push({
                id: `ext:${call.packageName}:${call.line}`,
                kind: "external",
                lane: "external",
                label: call.packageName,
                entityId: id,
                evidence,
                origin: "static",
                confidence: 1
            });
        }
        for (const item of navigations.filter((nav) => nav.callerId === id && nav.kind !== "route-def")) {
            const target = item.targetPath.split("?")[0];
            if (!item.targetStatic) {
                gaps.push({ afterStep: stepId, reason: "URL built at runtime", candidates: [] });
                continue;
            }
            if (pages.size === 0 || pages.has(target) || pages.has(target.replace(/\/:[^/]+/g, "/:param"))) {
                navigation = target;
                steps.push({
                    id: `nav:${target}`,
                    kind: "navigation",
                    lane: "page",
                    label: target,
                    entityId: id,
                    evidence,
                    origin: "static",
                    confidence: 1
                });
            }
        }

        for (const target of calls.get(id) ?? []) {
            if (!visited.has(target)) {
                queue.push(target);
            }
        }
        if (depth >= 12 && (calls.get(id) ?? []).some((target) => !visited.has(target))) {
            gaps.push({ afterStep: stepId, reason: "path continues (limit reached)", candidates: [] });
        }
    }

    const hasOutcome = matchedRoutes.length > 0 || dbNames.length > 0 || externalNames.length > 0 || navigation !== "";
    const onlyState = steps.every((step) => step.kind === "ui_event" || step.kind === "state" || step.kind === "service");
    return {
        noise: gaps.length === 0 && (!hasOutcome || (onlyState && matchedRoutes.length === 0)),
        dropped,
        steps,
        draft: {
            entryId: root.id,
            entryFile: root.file,
            entrySymbol: root.symbol,
            entryKind: root.kind,
            route: matchedRoutes[0] ?? (root.kind === "handler" ? root.trigger : ""),
            db: dbNames,
            external: externalNames,
            navigation,
            steps,
            edges,
            gaps,
            triggers: [root.trigger]
        }
    };
}

function signature(draft: Draft): string {
    return [
        draft.entryFile,
        draft.route,
        [...draft.db].sort().join(","),
        draft.navigation
    ].join("|");
}

function mergeDrafts(drafts: Draft[]): Draft[] {
    const bySignature = new Map<string, Draft>();
    const backend: Draft[] = [];
    const crossed = new Set(drafts.filter((draft) => draft.entryKind !== "handler").map((draft) => draft.route).filter(Boolean));
    for (const draft of drafts) {
        if (draft.entryKind === "handler") {
            if (!crossed.has(draft.route)) {
                backend.push(draft);
            }
            continue;
        }
        const key = signature(draft);
        const existing = bySignature.get(key);
        if (!existing) {
            bySignature.set(key, draft);
            continue;
        }
        for (const trigger of draft.triggers) {
            if (!existing.triggers.includes(trigger)) {
                existing.triggers.push(trigger);
            }
        }
    }
    return [...bySignature.values(), ...backend];
}

function nameDraft(draft: Draft): Flow | null {
    const blob = `${draft.entryFile} ${draft.route} ${draft.entrySymbol}`.toLowerCase();
    const actor = blob.includes("admin") ? "admin" : draft.entryKind === "handler" ? "system" : "user";
    const resource = resourceOf(draft.route);
    const verb = draft.route.split(" ")[0] ?? "";
    let action = dictionaryAction(blob);
    if (!action && verb === "POST") {
        action = `create ${resource.replace(/s$/, "")}`;
    } else if (!action && verb === "GET" && draft.route.includes(":")) {
        action = `view ${resource.replace(/s$/, "")} details`;
    } else if (!action && verb === "GET") {
        action = `view ${resource}`;
    } else if (!action && (verb === "PUT" || verb === "PATCH")) {
        action = `update ${resource.replace(/s$/, "")}`;
    } else if (!action && verb === "DELETE") {
        action = `delete ${resource.replace(/s$/, "")}`;
    } else if (!action) {
        action = pageAction(draft.entryFile);
    }
    if (!action || /handler|submit/i.test(action)) {
        action = pageAction(draft.entryFile) || "continue";
    }
    const title = `${actor.charAt(0).toUpperCase()}${actor.slice(1)} ${action} flow`.replace(/\s+/g, " ");
    if (NOISE_TITLE.test(title) || NOISE_TITLE.test(draft.entrySymbol) && !action) {
        return null;
    }
    const layers = [...new Set(draft.steps.map((step) => step.lane))];
    let score = draft.route ? 3 : 0;
    score += draft.db.length * 3;
    score += draft.external.length * 2;
    score += draft.navigation ? 1 : 0;
    score += Math.max(0, layers.length - 1);
    if (layers.length < 3 && LOW_VALUE.test(title)) {
        score -= 3;
    }
    const groups = collapseHelpers(draft.steps);
    const summary = [draft.entrySymbol, draft.route, draft.db[0], draft.navigation].filter(Boolean).join(" -> ");
    const flow = {
        id: stableId(draft.entryId, draft.route || draft.navigation || draft.entrySymbol),
        title,
        titleOriginal: title,
        languages: ["js"] as Array<"js">,
        actor,
        entry: {
            kind: draft.entryKind,
            label: draft.entrySymbol,
            evidence: draft.steps[0].evidence
        },
        summary,
        layers,
        score,
        steps: draft.steps,
        edges: draft.edges,
        gaps: draft.gaps,
        groups,
        stats: {
            stepCount: draft.steps.length,
            helperCount: groups.reduce((sum, group) => sum + group.stepIds.length, 0),
            gapCount: draft.gaps.length
        },
        reworded: false,
        triggers: draft.triggers,
        group: draft.entryKind === "handler" ? "Backend flows" as const : LOW_VALUE.test(title) ? "Other flows" as const : "Main flows" as const
    };
    const parsed = flowSchema.safeParse(flow);
    return parsed.success ? parsed.data : null;
}

function resourceOf(route: string): string {
    const parts = (route.split(" ")[1] ?? "").split("/").filter(Boolean);
    while (parts.length > 0 && (parts[parts.length - 1] === ":param" || parts[parts.length - 1].startsWith(":"))) {
        parts.pop();
    }
    const resource = parts.pop() ?? "item";
    return resource === "api" ? "item" : resource;
}

function pageAction(file: string): string {
    const base = file.split("/").pop()?.replace(/\.[^.]+$/, "") ?? "";
    return base
        .replace(/(Screen|Page|View)$/i, "")
        .replace(/([A-Z])/g, " $1")
        .trim()
        .toLowerCase();
}

function dictionaryAction(blob: string): string {
    const table: Array<[RegExp, string]> = [
        [/checkout/, "checkout"],
        [/logout|log out|sign out/, "log out"],
        [/login|log in|sign in/, "log in"],
        [/register|signup|sign up/, "sign up"],
        [/add to cart|cart/, "add to cart"],
        [/search/, "search"],
        [/contact/, "send message"],
        [/payment|pay/, "pay"],
        [/profile/, "update profile"],
        [/upload/, "upload"],
        [/reset password/, "reset password"]
    ];
    for (const [pattern, action] of table) {
        if (pattern.test(blob)) {
            return action;
        }
    }
    return "";
}

function collapseHelpers(steps: Flow["steps"]): Flow["groups"] {
    const ids = steps.filter((step) => step.kind === "service" && HELPERS.test(step.label)).map((step) => step.id);
    if (ids.length < 2) {
        return [];
    }
    const id = `group:${ids[0]}`;
    for (const step of steps) {
        if (ids.includes(step.id)) {
            step.groupId = id;
        }
    }
    return [{ id, label: `${ids.length} helper functions`, stepIds: ids }];
}

export function forbiddenLabel(value: string): boolean {
    return NOISE_TITLE.test(value);
}
