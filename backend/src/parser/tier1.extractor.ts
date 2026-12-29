import traverse from "@babel/traverse";

import { File, Node, ObjectExpression } from "@babel/types";

import {
    DbOperationEvidence,
    NavigationEvidence,
    RequestEvidence
} from "../models/graph.types";

import { enclosingCallableId } from "./callable";

const DB_PACKAGES = new Set([
    "@prisma/client",
    "sequelize",
    "knex",
    "pg",
    "mysql2",
    "@supabase/supabase-js"
]);

const EXTERNAL_PACKAGES = new Set([
    "stripe",
    "paypal",
    "paypal-rest-sdk",
    "@paypal/checkout-server-sdk",
    "nodemailer",
    "resend",
    "twilio",
    "mailgun.js",
    "mailgun-js",
    "@sendgrid/mail",
    "firebase-admin",
    "aws-sdk",
    "@aws-sdk/client-ses",
    "@aws-sdk/client-sns"
]);

const ROUTER_PACKAGES = new Set(["react-router-dom", "react-router"]);

const READ = new Set([
    "find", "findOne", "findMany", "findFirst", "findUnique", "findAll",
    "count", "select", "query", "get"
]);
const WRITE = new Set([
    "create", "createMany", "insert", "update", "updateMany", "upsert",
    "delete", "deleteMany", "destroy", "del", "save"
]);

export interface ExternalCallEvidence {
    packageName: string;
    method: string;
    callerId: string | null;
    filePath: string;
    line: number;
}

export interface RtkEndpoint {
    name: string;
    method: string;
    url: string;
    urlStatic: boolean;
}

export interface Tier1Evidence {
    requests: RequestEvidence[];
    navigations: NavigationEvidence[];
    dbOperations: DbOperationEvidence[];
    externalCalls: ExternalCallEvidence[];
    packages: string[];
    endpoints: RtkEndpoint[];
}

function prop(object: ObjectExpression, name: string): Node | null {
    for (const property of object.properties) {
        if (
            property.type === "ObjectProperty" &&
            property.key.type === "Identifier" &&
            property.key.name === name
        ) {
            return property.value;
        }
    }
    return null;
}

function staticUrl(
    node: Node | null | undefined,
    constants: Map<string, string> = new Map()
): { url: string; isStatic: boolean } {
    if (!node) {
        return { url: "", isStatic: false };
    }
    if (node.type === "StringLiteral") {
        return { url: node.value, isStatic: true };
    }
    if (node.type === "Identifier" && constants.has(node.name)) {
        return { url: constants.get(node.name) ?? "", isStatic: true };
    }
    if (node.type === "TemplateLiteral") {
        let url = "";
        let resolved = true;
        node.quasis.forEach((quasi, index) => {
            url += quasi.value.cooked ?? "";
            const expression = node.expressions[index];
            if (!expression) {
                return;
            }
            const folded = staticUrl(expression, constants);
            if (folded.url && folded.isStatic) {
                url += folded.url;
                return;
            }
            url += ":param";
            resolved = false;
        });
        return { url, isStatic: url.startsWith("/") || url.startsWith("http") || resolved };
    }
    if (node.type === "BinaryExpression" && node.operator === "+") {
        const left = staticUrl(node.left, constants);
        const right = staticUrl(node.right, constants);
        if (!left.url && !right.url) {
            return { url: "", isStatic: false };
        }
        return {
            url: `${left.url || ":param"}${right.url || ":param"}`,
            isStatic: Boolean(left.url || right.url)
        };
    }
    return { url: "", isStatic: false };
}

export function stringConstants(ast: File): Map<string, string> {
    const constants = new Map<string, string>();
    traverse(ast, {
        VariableDeclarator(path) {
            if (path.node.id.type !== "Identifier" || !path.node.init) {
                return;
            }
            const folded = staticUrl(path.node.init, constants);
            if (folded.isStatic && folded.url) {
                constants.set(path.node.id.name, folded.url);
            }
        }
    });
    return constants;
}

function operationOf(method: string): DbOperationEvidence["operation"] {
    if (WRITE.has(method)) {
        return method === "create" || method === "insert" ? "create" : method === "save" ? "save" : method.startsWith("delete") || method === "destroy" || method === "del" ? "delete" : "update";
    }
    return "read";
}

export function extractTier1(
    ast: File,
    filePath: string,
    constants: Map<string, string> = stringConstants(ast)
): Tier1Evidence {
    const requests: RequestEvidence[] = [];
    const navigations: NavigationEvidence[] = [];
    const dbOperations: DbOperationEvidence[] = [];
    const externalCalls: ExternalCallEvidence[] = [];
    const packages: string[] = [];

    const imported = new Map<string, string>();
    const routerTags = new Set<string>();
    const navigateBindings = new Set<string>();
    const historyBindings = new Set<string>();
    const dbRoots = new Map<string, "prisma" | "sequelize" | "knex" | "sql" | "supabase">();
    const sequelizeModels = new Map<string, string>();
    const externalRoots = new Map<string, string>();
    const rtkEndpoints = new Map<string, { url: string; method: string; isStatic: boolean }>();
    const rtkHooks = new Map<string, string>();
    const fold = (node: Node | null | undefined) => staticUrl(node, constants);

    traverse(ast, {
        ImportDeclaration(path) {
            const source = path.node.source.value;
            if (!source.startsWith(".") && !packages.includes(source)) {
                packages.push(source);
            }
            for (const specifier of path.node.specifiers) {
                if (
                    specifier.type === "ImportSpecifier" ||
                    specifier.type === "ImportDefaultSpecifier"
                ) {
                    imported.set(specifier.local.name, source);
                    if (ROUTER_PACKAGES.has(source) && specifier.type === "ImportSpecifier") {
                        const importedName = specifier.imported.type === "Identifier"
                            ? specifier.imported.name
                            : specifier.local.name;
                        if (importedName === "Link" || importedName === "NavLink" || importedName === "Navigate") {
                            routerTags.add(specifier.local.name);
                        }
                        if (importedName === "Route") {
                            routerTags.add(specifier.local.name);
                        }
                        if (importedName === "useNavigate" || importedName === "useHistory") {
                            navigateBindings.add(specifier.local.name);
                        }
                    }
                    if (source === "history" && specifier.type === "ImportDefaultSpecifier") {
                        historyBindings.add(specifier.local.name);
                    }
                    if (EXTERNAL_PACKAGES.has(source)) {
                        externalRoots.set(specifier.local.name, source);
                    }
                }
            }
        },
        VariableDeclarator(path) {
            const id = path.node.id;
            const init = path.node.init;
            if (id.type !== "Identifier" || !init) {
                return;
            }
            if (
                init.type === "CallExpression" &&
                init.callee.type === "Identifier" &&
                navigateBindings.has(init.callee.name)
            ) {
                navigateBindings.add(id.name);
            }
            if (init.type === "NewExpression") {
                const constructorName = init.callee.type === "Identifier"
                    ? init.callee.name
                    : init.callee.type === "MemberExpression" && init.callee.object.type === "Identifier"
                        ? init.callee.object.name
                        : "";
                const source = imported.get(constructorName) ?? "";
                if (DB_PACKAGES.has(source)) {
                    dbRoots.set(id.name, clientKind(source));
                }
            }
            if (
                init.type === "CallExpression" &&
                init.callee.type === "Identifier" &&
                imported.get(init.callee.name) === "knex"
            ) {
                dbRoots.set(id.name, "knex");
            }
            if (
                init.type === "CallExpression" &&
                init.callee.type === "MemberExpression" &&
                init.callee.property.type === "Identifier" &&
                (init.callee.property.name === "createPool" || init.callee.property.name === "createConnection") &&
                init.callee.object.type === "Identifier" &&
                (imported.get(init.callee.object.name) === "mysql2" || imported.get(init.callee.object.name) === "pg")
            ) {
                dbRoots.set(id.name, "sql");
            }
            if (
                init.type === "CallExpression" &&
                init.callee.type === "Identifier" &&
                imported.get(init.callee.name) === "@supabase/supabase-js"
            ) {
                dbRoots.set(id.name, "supabase");
            }
            if (
                init.type === "CallExpression" &&
                init.callee.type === "MemberExpression" &&
                init.callee.property.type === "Identifier" &&
                init.callee.property.name === "define" &&
                init.callee.object.type === "Identifier" &&
                dbRoots.get(init.callee.object.name) === "sequelize" &&
                init.arguments[0]?.type === "StringLiteral"
            ) {
                sequelizeModels.set(id.name, init.arguments[0].value);
            }
            if (
                init.type === "CallExpression" &&
                init.callee.type === "Identifier" &&
                (init.callee.name === "createApi" || imported.get(init.callee.name) === "@reduxjs/toolkit/query/react")
            ) {
                collectRtk(init.arguments[0], rtkEndpoints, constants);
            }
        }
    });

    for (const [name, source] of imported) {
        if (source === "sequelize" && name === "Sequelize") {
            continue;
        }
    }

    traverse(ast, {
        VariableDeclarator(path) {
            const id = path.node.id;
            const init = path.node.init;
            if (id.type !== "Identifier" || !init || init.type !== "CallExpression") {
                return;
            }
            if (
                init.callee.type === "MemberExpression" &&
                init.callee.property.type === "Identifier" &&
                init.callee.property.name === "injectEndpoints" &&
                init.arguments[0]?.type === "ObjectExpression"
            ) {
                collectRtk(init.arguments[0], rtkEndpoints, constants);
            }
            if (init.callee.type === "Identifier" && rtkEndpoints.size > 0) {
                const endpoint = hookEndpoint(init.callee.name);
                if (endpoint && rtkEndpoints.has(endpoint)) {
                    rtkHooks.set(init.callee.name, endpoint);
                }
            }
        },
        CallExpression(path) {
            const callee = path.node.callee;
            const line = path.node.loc?.start.line ?? 0;
            if (callee.type === "Identifier" && navigateBindings.has(callee.name)) {
                const target = fold(path.node.arguments[0]);
                if (target.url) {
                    navigations.push({
                        kind: "navigate",
                        targetPath: target.url,
                        targetStatic: target.isStatic,
                        componentName: null,
                        callerId: enclosingCallableId(path, filePath),
                        filePath,
                        line,
                        column: path.node.loc?.start.column
                    });
                }
            }
            if (callee.type === "Identifier" && rtkEndpoints.has(hookEndpoint(callee.name) ?? "")) {
                const endpoint = hookEndpoint(callee.name) ?? "";
                const spec = rtkEndpoints.get(endpoint);
                if (spec) {
                    requests.push({
                        method: spec.method,
                        url: spec.url,
                        urlStatic: spec.isStatic,
                        client: "fetch",
                        callerId: enclosingCallableId(path, filePath),
                        line,
                        column: path.node.loc?.start.column
                    });
                }
            }
            if (
                callee.type === "Identifier" &&
                (callee.name === "useQuery" || callee.name === "useMutation" || callee.name === "useSWR") &&
                (imported.get(callee.name)?.includes("react-query") ||
                    imported.get(callee.name)?.includes("@tanstack/react-query") ||
                    imported.get(callee.name) === "swr" ||
                    imported.has(callee.name))
            ) {
                const inner = queryTarget(path.node.arguments, callee.name === "useSWR");
                if (inner) {
                    requests.push({
                        method: inner.method,
                        url: inner.url,
                        urlStatic: inner.isStatic,
                        client: "fetch",
                        callerId: enclosingCallableId(path, filePath),
                        line,
                        column: path.node.loc?.start.column
                    });
                }
            }
            if (
                callee.type === "MemberExpression" &&
                callee.property.type === "Identifier" &&
                callee.object.type === "MemberExpression" &&
                callee.object.object.type === "Identifier" &&
                callee.object.property.type === "Identifier" &&
                dbRoots.get(callee.object.object.name) === "prisma" &&
                (READ.has(callee.property.name) || WRITE.has(callee.property.name))
            ) {
                dbOperations.push({
                    operation: operationOf(callee.property.name),
                    method: callee.property.name,
                    model: callee.object.property.name,
                    modelResolved: true,
                    callerId: enclosingCallableId(path, filePath),
                    filePath,
                    line,
                    column: callee.loc?.start.column
                });
            }
            if (
                callee.type === "MemberExpression" &&
                callee.property.type === "Identifier" &&
                callee.object.type === "Identifier" &&
                sequelizeModels.has(callee.object.name) &&
                (READ.has(callee.property.name) || WRITE.has(callee.property.name))
            ) {
                dbOperations.push({
                    operation: operationOf(callee.property.name),
                    method: callee.property.name,
                    model: sequelizeModels.get(callee.object.name) ?? callee.object.name,
                    modelResolved: true,
                    callerId: enclosingCallableId(path, filePath),
                    filePath,
                    line,
                    column: callee.loc?.start.column
                });
            }
            if (
                callee.type === "MemberExpression" &&
                callee.property.type === "Identifier" &&
                (READ.has(callee.property.name) || WRITE.has(callee.property.name)) &&
                callee.object.type === "CallExpression" &&
                callee.object.callee.type === "Identifier" &&
                dbRoots.get(callee.object.callee.name) === "knex" &&
                callee.object.arguments[0]?.type === "StringLiteral"
            ) {
                dbOperations.push({
                    operation: operationOf(callee.property.name),
                    method: callee.property.name,
                    model: callee.object.arguments[0].value,
                    modelResolved: true,
                    callerId: enclosingCallableId(path, filePath),
                    filePath,
                    line,
                    column: callee.loc?.start.column
                });
            }
            if (
                callee.type === "MemberExpression" &&
                callee.property.type === "Identifier" &&
                (READ.has(callee.property.name) || WRITE.has(callee.property.name)) &&
                callee.object.type === "CallExpression" &&
                callee.object.callee.type === "MemberExpression" &&
                callee.object.callee.property.type === "Identifier" &&
                callee.object.callee.property.name === "from" &&
                callee.object.callee.object.type === "Identifier" &&
                dbRoots.get(callee.object.callee.object.name) === "supabase" &&
                callee.object.arguments[0]?.type === "StringLiteral"
            ) {
                dbOperations.push({
                    operation: operationOf(callee.property.name),
                    method: callee.property.name,
                    model: callee.object.arguments[0].value,
                    modelResolved: true,
                    callerId: enclosingCallableId(path, filePath),
                    filePath,
                    line,
                    column: callee.loc?.start.column
                });
            }
            if (
                callee.type === "MemberExpression" &&
                callee.property.type === "Identifier" &&
                (callee.property.name === "query") &&
                callee.object.type === "Identifier" &&
                dbRoots.get(callee.object.name) === "sql"
            ) {
                dbOperations.push({
                    operation: "read",
                    method: "query",
                    model: null,
                    modelResolved: true,
                    callerId: enclosingCallableId(path, filePath),
                    filePath,
                    line,
                    column: callee.loc?.start.column
                });
            }
            let externalRoot: string | null = null;
            if (callee.type === "MemberExpression") {
                let current: Node = callee;
                while (current.type === "MemberExpression") {
                    current = current.object;
                }
                if (current.type === "Identifier") {
                    externalRoot = externalRoots.get(current.name) ?? null;
                }
            }
            if (externalRoot && callee.type === "MemberExpression" && callee.property.type === "Identifier") {
                externalCalls.push({
                    packageName: externalRoot,
                    method: callee.property.name,
                    callerId: enclosingCallableId(path, filePath),
                    filePath,
                    line
                });
            }
            if (
                callee.type === "MemberExpression" &&
                callee.property.type === "Identifier" &&
                callee.property.name === "redirect" &&
                callee.object.type === "Identifier" &&
                isParameter(path, callee.object.name)
            ) {
                const target = fold(path.node.arguments[0]);
                if (target.url) {
                    navigations.push({
                        kind: "navigate",
                        targetPath: target.url,
                        targetStatic: target.isStatic,
                        componentName: null,
                        callerId: enclosingCallableId(path, filePath),
                        filePath,
                        line,
                        column: path.node.loc?.start.column
                    });
                }
            }
            if (
                callee.type === "MemberExpression" &&
                callee.property.type === "Identifier" &&
                (callee.property.name === "push" || callee.property.name === "redirect") &&
                callee.object.type === "Identifier" &&
                (historyBindings.has(callee.object.name) || navigateBindings.has(callee.object.name))
            ) {
                const target = fold(path.node.arguments[0]);
                if (target.url) {
                    navigations.push({
                        kind: "navigate",
                        targetPath: target.url,
                        targetStatic: target.isStatic,
                        componentName: null,
                        callerId: enclosingCallableId(path, filePath),
                        filePath,
                        line,
                        column: path.node.loc?.start.column
                    });
                }
            }
        },
        JSXOpeningElement(path) {
            if (path.node.name.type !== "JSXIdentifier" || !routerTags.has(path.node.name.name)) {
                return;
            }
            const tag = path.node.name.name;
            if (imported.get(tag) && ROUTER_PACKAGES.has(imported.get(tag) ?? "") && tag !== "Link" && tag !== "NavLink" && tag !== "Navigate") {
                const pathAttribute = path.node.attributes.find(
                    (item) =>
                        item.type === "JSXAttribute" &&
                        item.name.type === "JSXIdentifier" &&
                        item.name.name === "path"
                );
                const index = path.node.attributes.some(
                    (item) =>
                        item.type === "JSXAttribute" &&
                        item.name.type === "JSXIdentifier" &&
                        item.name.name === "index"
                );
                const pathValue = pathAttribute && pathAttribute.type === "JSXAttribute"
                    ? staticUrl(
                        pathAttribute.value?.type === "StringLiteral"
                            ? pathAttribute.value
                            : pathAttribute.value?.type === "JSXExpressionContainer"
                                ? pathAttribute.value.expression
                                : null
                    )
                    : { url: index ? "/" : "", isStatic: index };
                const joined = joinRoute(path, pathValue.url);
                if (joined) {
                    navigations.push({
                        kind: "route-def",
                        targetPath: joined,
                        targetStatic: pathValue.isStatic,
                        componentName: null,
                        callerId: null,
                        filePath,
                        line: path.node.loc?.start.line ?? 0
                    });
                }
                return;
            }
            const attribute = path.node.attributes.find(
                (item) =>
                    item.type === "JSXAttribute" &&
                    item.name.type === "JSXIdentifier" &&
                    item.name.name === "to"
            );
            if (!attribute || attribute.type !== "JSXAttribute") {
                return;
            }
            const expression = attribute.value?.type === "StringLiteral"
                ? attribute.value
                : attribute.value?.type === "JSXExpressionContainer"
                    ? attribute.value.expression
                    : null;
            const target = staticUrl(expression);
            if (!target.url) {
                return;
            }
            navigations.push({
                kind: "link",
                targetPath: target.url,
                targetStatic: target.isStatic,
                componentName: null,
                callerId: null,
                filePath,
                line: path.node.loc?.start.line ?? 0,
                column: path.node.loc?.start.column
            });
        }
    });

    return {
        requests,
        navigations,
        dbOperations,
        externalCalls,
        packages,
        endpoints: [...rtkEndpoints.entries()].map(([name, spec]) => ({
            name,
            method: spec.method,
            url: spec.url,
            urlStatic: spec.isStatic
        }))
    };
}

/**
 * RTK Query hooks are generated in the slice and called from screens.
 * A query hook is the request. A mutation hook only creates a trigger;
 * the request is the later call of that trigger.
 */
export function linkRtkRequests(
    ast: File,
    filePath: string,
    endpoints: Map<string, RtkEndpoint>
): RequestEvidence[] {
    const requests: RequestEvidence[] = [];
    const triggers = new Map<string, RtkEndpoint>();

    traverse(ast, {
        CallExpression(path) {
            const callee = path.node.callee;
            if (callee.type !== "Identifier") {
                return;
            }
            const endpointName = hookEndpoint(callee.name);
            const endpoint = endpointName ? endpoints.get(endpointName) : undefined;
            if (!endpoint || !endpoint.url) {
                return;
            }
            const mutation = /Mutation$/.test(callee.name);
            if (mutation) {
                const parent = path.parentPath.node;
                if (parent.type === "VariableDeclarator" && parent.id.type === "ArrayPattern") {
                    const first = parent.id.elements[0];
                    if (first?.type === "Identifier") {
                        triggers.set(first.name, endpoint);
                    }
                }
                return;
            }
            requests.push({
                method: endpoint.method,
                url: endpoint.url,
                urlStatic: endpoint.urlStatic,
                client: "fetch",
                callerId: enclosingCallableId(path, filePath),
                line: path.node.loc?.start.line ?? 0,
                column: path.node.loc?.start.column
            });
        }
    });

    traverse(ast, {
        CallExpression(path) {
            const callee = path.node.callee;
            if (callee.type !== "Identifier") {
                return;
            }
            const endpoint = triggers.get(callee.name);
            if (!endpoint) {
                return;
            }
            requests.push({
                method: endpoint.method,
                url: endpoint.url,
                urlStatic: endpoint.urlStatic,
                client: "fetch",
                callerId: enclosingCallableId(path, filePath),
                line: path.node.loc?.start.line ?? 0,
                column: path.node.loc?.start.column
            });
        }
    });

    return requests;
}

function joinRoute(
    jsxPath: { parentPath: { node: Node; parentPath: unknown } | null },
    own: string
): string {
    const parents: string[] = [];
    const openingParent = jsxPath.parentPath?.parentPath as { node: Node; parentPath: unknown } | null;
    let current: { node: Node; parentPath: unknown } | null = openingParent;
    while (current) {
        const node = current.node;
        if (
            node.type === "JSXElement" &&
            node.openingElement.name.type === "JSXIdentifier" &&
            node.openingElement.name.name === "Route"
        ) {
            const attribute = node.openingElement.attributes.find(
                (item) =>
                    item.type === "JSXAttribute" &&
                    item.name.type === "JSXIdentifier" &&
                    item.name.name === "path" &&
                    item.value?.type === "StringLiteral"
            );
            if (attribute && attribute.type === "JSXAttribute" && attribute.value?.type === "StringLiteral") {
                parents.unshift(attribute.value.value);
            }
        }
        current = current.parentPath as { node: Node; parentPath: unknown } | null;
    }
    const parts = [...parents, own === "/" ? "" : own]
        .flatMap((part) => part.split("/"))
        .filter(Boolean);
    return `/${parts.join("/")}`;
}

function isParameter(path: { parentPath: { node: Node; parentPath: unknown } | null }, name: string): boolean {
    let current: { node: Node; parentPath: unknown } | null = path.parentPath as { node: Node; parentPath: unknown } | null;
    while (current) {
        const node = current.node;
        if (node.type === "FunctionDeclaration" || node.type === "FunctionExpression" || node.type === "ArrowFunctionExpression") {
            return node.params.some((param) => param.type === "Identifier" && param.name === name);
        }
        current = current.parentPath as { node: Node; parentPath: unknown } | null;
    }
    return false;
}

function clientKind(source: string): "prisma" | "sequelize" | "knex" | "sql" | "supabase" {
    if (source === "@prisma/client") {
        return "prisma";
    }
    if (source === "sequelize") {
        return "sequelize";
    }
    if (source === "knex") {
        return "knex";
    }
    if (source === "@supabase/supabase-js") {
        return "supabase";
    }
    return "sql";
}

function hookEndpoint(name: string): string | null {
    const match = name.match(/^use([A-Z].+?)(Lazy)?(Query|Mutation)$/);
    if (!match) {
        return null;
    }
    return match[1].charAt(0).toLowerCase() + match[1].slice(1);
}

function collectRtk(
    argument: Node | null | undefined,
    into: Map<string, { url: string; method: string; isStatic: boolean }>,
    constants: Map<string, string>
): void {
    if (!argument || argument.type !== "ObjectExpression") {
        return;
    }
    const endpoints = prop(argument, "endpoints");
    const body = endpoints?.type === "ArrowFunctionExpression" || endpoints?.type === "FunctionExpression"
        ? endpoints.body
        : null;
    if (!body || body.type !== "ObjectExpression") {
        return;
    }
    for (const property of body.properties) {
        if (property.type !== "ObjectProperty" || property.key.type !== "Identifier") {
            continue;
        }
        if (property.value.type !== "CallExpression") {
            continue;
        }
        const callee = property.value.callee;
        if (
            callee.type !== "MemberExpression" ||
            callee.property.type !== "Identifier" ||
            (callee.property.name !== "query" && callee.property.name !== "mutation")
        ) {
            continue;
        }
        const options = property.value.arguments[0];
        if (!options || options.type !== "ObjectExpression") {
            continue;
        }
        const query = prop(options, "query");
        const spec = readQuery(query, constants);
        if (spec) {
            into.set(property.key.name, {
                ...spec,
                method: callee.property.name === "mutation" && spec.method === "GET" ? "POST" : spec.method
            });
        }
    }
}

function readQuery(
    node: Node | null,
    constants: Map<string, string>
): { url: string; method: string; isStatic: boolean } | null {
    if (!node) {
        return null;
    }
    if (node.type === "ArrowFunctionExpression" || node.type === "FunctionExpression") {
        if (
            node.body.type === "StringLiteral" ||
            node.body.type === "TemplateLiteral" ||
            node.body.type === "Identifier"
        ) {
            const url = staticUrl(node.body, constants);
            return { url: url.url, method: "GET", isStatic: url.isStatic };
        }
        if (node.body.type === "ObjectExpression") {
            const url = staticUrl(prop(node.body, "url"), constants);
            const methodNode = prop(node.body, "method");
            const method = methodNode?.type === "StringLiteral" ? methodNode.value.toUpperCase() : "GET";
            return { url: url.url, method, isStatic: url.isStatic };
        }
        if (node.body.type === "BlockStatement") {
            for (const statement of node.body.body) {
                if (statement.type !== "ReturnStatement" || !statement.argument) {
                    continue;
                }
                if (statement.argument.type === "ObjectExpression") {
                    const url = staticUrl(prop(statement.argument, "url"), constants);
                    const methodNode = prop(statement.argument, "method");
                    const method = methodNode?.type === "StringLiteral" ? methodNode.value.toUpperCase() : "GET";
                    return { url: url.url, method, isStatic: url.isStatic };
                }
            }
        }
    }
    return null;
}

function queryTarget(
    args: Node[],
    swr: boolean
): { url: string; method: string; isStatic: boolean } | null {
    if (swr) {
        const url = staticUrl(args[0]);
        return url.url ? { url: url.url, method: "GET", isStatic: url.isStatic } : null;
    }
    const options = args[0];
    if (!options || options.type !== "ObjectExpression") {
        return null;
    }
    const queryFn = prop(options, "queryFn") ?? prop(options, "mutationFn");
    if (!queryFn || (queryFn.type !== "ArrowFunctionExpression" && queryFn.type !== "FunctionExpression")) {
        return null;
    }
    const body = queryFn.body;
    if (body.type === "CallExpression") {
        return callToRequest(body);
    }
    if (body.type === "BlockStatement") {
        for (const statement of body.body) {
            if (
                statement.type === "ReturnStatement" &&
                statement.argument?.type === "CallExpression"
            ) {
                return callToRequest(statement.argument);
            }
        }
    }
    return null;
}

function callToRequest(call: Node): { url: string; method: string; isStatic: boolean } | null {
    if (call.type !== "CallExpression") {
        return null;
    }
    if (call.callee.type === "Identifier" && call.callee.name === "fetch") {
        const url = staticUrl(call.arguments[0]);
        return { url: url.url, method: "GET", isStatic: url.isStatic };
    }
    if (
        call.callee.type === "MemberExpression" &&
        call.callee.property.type === "Identifier" &&
        call.callee.object.type === "Identifier"
    ) {
        const url = staticUrl(call.arguments[0]);
        return {
            url: url.url,
            method: call.callee.property.name.toUpperCase(),
            isStatic: url.isStatic
        };
    }
    return null;
}
