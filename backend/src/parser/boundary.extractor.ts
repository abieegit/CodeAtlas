import traverse from "@babel/traverse";

import { File, Node, StringLiteral, TemplateLiteral } from "@babel/types";

import {
    RequestEvidence,
    RouteEvidence,
    RouteMountEvidence
} from "../models/graph.types";

import { enclosingCallableId } from "./callable";

const HTTP_METHODS = new Set([
    "get",
    "post",
    "put",
    "patch",
    "delete",
    "head",
    "options",
    "all"
]);

/**
 * callees whose result is a router object. Restricting route detection to
 * variables created this way (or named like the framework's own `app` /
 * `router`) is what keeps `map.get("k")`, `record.get("n")` and test
 * helpers such as `request(app).get("/x")` from being read as endpoints.
 */
const ROUTER_FACTORIES = new Set([
    "Router",
    "router",
    "express",
    "application",
    "Application"
]);

const ROUTER_OBJECT_NAMES = new Set(["app", "router", "server", "api"]);

const HANDLER_WRAPPERS = new Set(["asyncHandler", "catchAsync", "wrap"]);

const MAX_ROUTES_PER_FILE = 40;
const MAX_REQUESTS_PER_FILE = 40;
const MAX_MOUNTS_PER_FILE = 20;
const MAX_EXTERNALS_PER_FILE = 30;

export interface BoundaryEvidence {
    routes: RouteEvidence[];
    requests: RequestEvidence[];
    mounts: RouteMountEvidence[];
    /** Import specifiers that are not local files (packages, builtins). */
    external: string[];
    truncated: boolean;
}

export interface BoundaryOptions {
    /** Ids of every callable in the repository, so imported handlers resolve. */
    entityIds: Set<string>;
    /** Resolves a relative import specifier to a repository-relative path. */
    resolveImport: (specifier: string) => string | null;
}

function staticTextOf(
    node: Node | null | undefined
): { text: string; isStatic: boolean } {

    if (node === null || node === undefined) {
        return { text: "", isStatic: false };
    }

    if (node.type === "StringLiteral") {
        return { text: node.value, isStatic: true };
    }

    if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
        return { text: node.quasis[0]?.value.cooked ?? "", isStatic: true };
    }

    return { text: "", isStatic: false };
}

/**
 * Best-effort assembly of a URL from a template or concatenation, using
 * string constants declared in the same file. Anything that cannot be
 * resolved statically is emitted as a `*` part with `isStatic: false`, so
 * nothing is guessed.
 */
function urlFromNode(
    node: Node | null | undefined,
    constants: Map<string, string>
): { url: string; isStatic: boolean } {

    const simple = staticTextOf(node);

    if (simple.isStatic) {
        return { url: simple.text, isStatic: true };
    }

    if (!node) {
        return { url: "", isStatic: false };
    }

    if (node.type === "TemplateLiteral") {

        let out = "";
        let fullyStatic = true;

        node.quasis.forEach((quasi, index) => {

            out += quasi.value.cooked ?? "";

            const expression = node.expressions[index];

            if (!expression) {
                return;
            }

            if (expression.type === "Identifier" && constants.has(expression.name)) {
                out += constants.get(expression.name) ?? "";
                return;
            }

            out += "*";
            fullyStatic = false;
        });

        return { url: out, isStatic: fullyStatic };
    }

    if (node.type === "BinaryExpression" && node.operator === "+") {

        const left = urlFromNode(node.left, constants);
        const right = urlFromNode(node.right, constants);

        return {
            url: `${left.url}${right.url}`,
            isStatic: left.isStatic && right.isStatic
        };
    }

    return { url: "", isStatic: false };
}

function calleeName(node: Node): string {

    if (node.type === "Identifier") {
        return node.name;
    }

    if (
        node.type === "MemberExpression" &&
        node.property.type === "Identifier"
    ) {
        return node.property.name;
    }

    return "";
}

function objectName(node: Node): string | null {

    if (
        node.type === "MemberExpression" &&
        node.object.type === "Identifier"
    ) {
        return node.object.name;
    }

    return null;
}

/**
 * Extracts the HTTP boundaries that are statically visible in one file:
 *
 *  - backend route registrations (`router.get("/x", handler)`),
 *  - `app.use("/prefix", router)` mounts,
 *  - outbound requests (`fetch`, axios-style calls).
 *
 * Route paths, handlers and methods come from the source text only. Nothing
 * here executes or guesses: an unresolvable URL is recorded as unresolvable.
 */
function resolveHandlerArgs(args: Node[]): { middleware: string[]; handler: string } {
    const middleware: string[] = [];
    let handler = "";

    args.forEach((arg, index) => {
        const last = index === args.length - 1;
        if (arg.type === "Identifier") {
            if (last) {
                handler = arg.name;
            } else {
                middleware.push(arg.name);
            }
            return;
        }
        if (
            arg.type === "CallExpression" &&
            HANDLER_WRAPPERS.has(calleeName(arg.callee)) &&
            arg.arguments[0]?.type === "Identifier"
        ) {
            handler = arg.arguments[0].name;
            return;
        }
        if (arg.type === "CallExpression") {
            middleware.push(calleeName(arg.callee) || "middleware");
        }
    });

    return { middleware, handler };
}

function routeChain(
    call: Node,
    isRouter: (node: Node) => boolean
): { path: string; steps: Array<{ method: string; args: Node[] }> } | null {
    const steps: Array<{ method: string; args: Node[] }> = [];
    let current: Node = call;

    while (
        current.type === "CallExpression" &&
        current.callee.type === "MemberExpression" &&
        current.callee.property.type === "Identifier"
    ) {
        const method = current.callee.property.name;
        if (method === "route") {
            const pathArg = current.arguments[0];
            if (!pathArg || pathArg.type !== "StringLiteral") {
                return null;
            }
            if (!isRouter(current.callee.object)) {
                return null;
            }
            return { path: pathArg.value, steps };
        }
        if (!HTTP_METHODS.has(method)) {
            return null;
        }
        steps.unshift({ method: method.toUpperCase(), args: current.arguments });
        current = current.callee.object;
    }

    return null;
}

export function extractBoundaries(
    ast: File,
    filePath: string,
    options: BoundaryOptions
): BoundaryEvidence {

    const routes: RouteEvidence[] = [];
    const requests: RequestEvidence[] = [];
    const mounts: RouteMountEvidence[] = [];
    const external: string[] = [];

    let truncated = false;

    /* Local string constants (`const BASE = "/api"`) for URL assembly. */
    const constants = new Map<string, string>();

    /* Locally bound import names, used to resolve handlers and mounts. */
    const importedFrom = new Map<string, string>();

    /* Identifiers that hold a router/app object in this file. */
    const routerNames = new Set<string>();

    /* Build 08 — axios.create({ baseURL }) instances, name → baseURL. */
    const axiosInstances = new Map<string, string>();

    traverse(ast, {

        VariableDeclarator(path) {

            const init = path.node.init;
            const id = path.node.id;

            if (
                id.type === "Identifier" &&
                init &&
                init.type === "StringLiteral"
            ) {
                constants.set(id.name, init.value);
            }

            /*
             * `const router = Router()`, `const app = express()`, and an
             * imported default used directly (`import { app } from …`) all
             * name a router object for registration calls.
             */
            if (
                id.type === "Identifier" &&
                init &&
                init.type === "CallExpression" &&
                init.callee.type === "Identifier" &&
                ROUTER_FACTORIES.has(init.callee.name)
            ) {
                routerNames.add(id.name);
            }

            /*
             * `const api = axios.create({ baseURL: "/api" })` — remember the
             * instance's static base URL so its requests can be prefixed.
             */
            if (
                id.type === "Identifier" &&
                init &&
                init.type === "CallExpression" &&
                init.callee.type === "MemberExpression" &&
                init.callee.object.type === "Identifier" &&
                init.callee.object.name === "axios" &&
                init.callee.property.type === "Identifier" &&
                init.callee.property.name === "create"
            ) {
                const config = init.arguments[0];

                if (config && config.type === "ObjectExpression") {
                    for (const property of config.properties) {
                        if (
                            property.type === "ObjectProperty" &&
                            property.key.type === "Identifier" &&
                            property.key.name === "baseURL" &&
                            property.value.type === "StringLiteral"
                        ) {
                            axiosInstances.set(id.name, property.value.value);
                        }
                    }
                }
            }
        },

        ImportDeclaration(path) {

            const resolved = options.resolveImport(path.node.source.value);

            if (!resolved) {

                /*
                 * A package or builtin dependency: recorded as an external
                 * boundary, never as an internal call target.
                 */
                if (
                    external.length < MAX_EXTERNALS_PER_FILE &&
                    !external.includes(path.node.source.value)
                ) {
                    external.push(path.node.source.value);
                }

                return;
            }

            for (const specifier of path.node.specifiers) {

                if (
                    specifier.type === "ImportSpecifier" ||
                    specifier.type === "ImportDefaultSpecifier"
                ) {
                    importedFrom.set(specifier.local.name, resolved);
                }
            }
        }
    });

    const handlerIdFor = (name: string): string | null => {

        const own = `function:${filePath}:${name}`;

        if (options.entityIds.has(own)) {
            return own;
        }

        const origin = importedFrom.get(name);

        if (!origin) {
            return null;
        }

        const imported = `function:${origin}:${name}`;

        return options.entityIds.has(imported) ? imported : null;
    };

    const isRouterObject = (node: Node): boolean => {

        if (node.type !== "Identifier") {
            return false;
        }

        return (
            routerNames.has(node.name) ||
            ROUTER_OBJECT_NAMES.has(node.name.toLowerCase())
        );
    };

    /**
     * A route registration is `router.get("/path", …)`. Requiring a
     * router-shaped receiver plus a leading-slash path is what stops
     * `record.get("n")`, `map.get(k)`, `byId.get(key)` and test calls such as
     * `request(app).get("/api/x")` from being read as endpoints.
     */
    const isRouteRegistration = (
        callee: Node,
        firstArg: Node | undefined
    ): { method: string; path: string } | null => {

        if (callee.type !== "MemberExpression" || !firstArg) {
            return null;
        }

        if (
            callee.object.type === "Identifier" &&
            axiosInstances.has(callee.object.name)
        ) {
            return null;
        }

        if (firstArg.type !== "StringLiteral" || !firstArg.value.startsWith("/")) {
            return null;
        }

        if (!isRouterObject(callee.object)) {
            return null;
        }

        if (
            callee.property.type !== "Identifier" ||
            !HTTP_METHODS.has(callee.property.name)
        ) {
            return null;
        }

        return {
            method: callee.property.name.toUpperCase(),
            path: firstArg.value
        };
    };

    traverse(ast, {

        CallExpression(path) {

            const line = path.node.loc?.start.line ?? 0;
            const column = path.node.loc?.start.column;
            const args = path.node.arguments;
            const callee = path.node.callee;

            /* ----------------------------------------------
             * app.use("/api", router) — router mounts
             * ---------------------------------------------- */
            if (
                callee.type === "MemberExpression" &&
                callee.property.type === "Identifier" &&
                callee.property.name === "use" &&
                isRouterObject(callee.object) &&
                args.length >= 2 &&
                args[0].type === "StringLiteral" &&
                args[1].type === "Identifier"
            ) {

                if (mounts.length < MAX_MOUNTS_PER_FILE) {
                    mounts.push({
                        prefix: (args[0] as StringLiteral).value,
                        targetName: (args[1] as { name: string }).name,
                        targetFile:
                            importedFrom.get(
                                (args[1] as { name: string }).name
                            ) ?? null,
                        line
                    });
                }

                return;
            }

            /* ----------------------------------------------
             * router.get("/x", middleware, handler)
             * ---------------------------------------------- */
            const parent = path.parent;
            const continued =
                parent.type === "MemberExpression" && parent.object === path.node;

            const chain = continued ? null : routeChain(path.node, isRouterObject);

            if (chain && chain.path.startsWith("/")) {

                for (const step of chain.steps) {

                    if (routes.length >= MAX_ROUTES_PER_FILE) {
                        truncated = true;
                        break;
                    }

                    const resolved = resolveHandlerArgs(step.args);
                    routes.push({
                        method: step.method,
                        path: chain.path,
                        mountPath: "",
                        fullPath: chain.path,
                        handler: resolved.handler,
                        handlerId: resolved.handler
                            ? handlerIdFor(resolved.handler)
                            : null,
                        line,
                        column,
                        middleware: resolved.middleware
                    });
                }

                if (chain.steps.length > 0) {
                    return;
                }
            }

            const registration = isRouteRegistration(callee, args[0]);

            if (registration) {

                if (routes.length >= MAX_ROUTES_PER_FILE) {
                    truncated = true;
                    return;
                }

                const resolved = resolveHandlerArgs(args.slice(1));
                const middleware = resolved.middleware;
                const handler = resolved.handler;
                const handlerId = handler ? handlerIdFor(handler) : null;

                routes.push({
                    method: registration.method,
                    path: registration.path,
                    mountPath: "",
                    fullPath: registration.path,
                    handler,
                    handlerId,
                    line,
                    column,
                    middleware
                });

                return;
            }

            /* ----------------------------------------------
             * fetch(url, { method }) / axios.get(url)
             * ---------------------------------------------- */
            const isAxiosCall =
                callee.type === "Identifier" && callee.name === "axios";

            const isFetch =
                callee.type === "Identifier" && callee.name === "fetch";

            const axiosObject = objectName(callee);
            const isAxiosInstance =
                axiosObject !== null && axiosInstances.has(axiosObject);

            const axiosStyle =
                callee.type === "MemberExpression" &&
                callee.property.type === "Identifier" &&
                HTTP_METHODS.has(callee.property.name) &&
                (axiosObject?.toLowerCase() === "axios" || isAxiosInstance);

            if (!isFetch && !axiosStyle && !isAxiosCall) {
                return;
            }

            if (requests.length >= MAX_REQUESTS_PER_FILE) {
                truncated = true;
                return;
            }

            const config = isAxiosCall && args[0]?.type === "ObjectExpression"
                ? args[0]
                : null;
            const configUrl = config?.properties.find(
                (property) =>
                    property.type === "ObjectProperty" &&
                    property.key.type === "Identifier" &&
                    property.key.name === "url"
            );
            const built = urlFromNode(
                config && configUrl && configUrl.type === "ObjectProperty"
                    ? configUrl.value
                    : (args[0] ?? null),
                constants
            );

            let url = built.url;
            const isStatic = built.isStatic;

            /*
             * Build 08 — prefix an axios-instance request with its static
             * baseURL (only when it is not already an absolute URL and not
             * already prefixed). Dynamic base URLs are left untouched.
             */
            if (
                isAxiosInstance &&
                isStatic &&
                url !== "" &&
                !/^https?:\/\//i.test(url)
            ) {
                const base = axiosInstances.get(axiosObject ?? "");

                if (base && !url.startsWith(base)) {
                    url = `${base.replace(/\/$/, "")}/${url.replace(/^\//, "")}`;
                }
            }

            let method = axiosStyle
                ? (callee as { property: { name: string } }).property.name.toUpperCase()
                : "GET";

            const methodSource = config ?? (isFetch && args[1]?.type === "ObjectExpression" ? args[1] : null);

            if (methodSource && methodSource.type === "ObjectExpression") {

                for (const property of methodSource.properties) {

                    if (
                        property.type === "ObjectProperty" &&
                        property.key.type === "Identifier" &&
                        property.key.name === "method" &&
                        property.value.type === "StringLiteral"
                    ) {
                        method = property.value.value.toUpperCase();
                    }
                }
            }

            requests.push({
                method,
                url,
                urlStatic: isStatic,
                client: isFetch ? "fetch" : "axios",
                callerId: enclosingCallableId(path, filePath),
                line,
                column
            });
        }
    });

    return { routes, requests, mounts, external, truncated };
}
