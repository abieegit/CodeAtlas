import traverse from "@babel/traverse";

import {
    ArrayExpression,
    File,
    JSXOpeningElement,
    Node,
    ObjectExpression
} from "@babel/types";

import { NavigationEvidence } from "../models/graph.types";

import { enclosingCallableId } from "./callable";

/*
 * Build 08 — supported frontend navigation / route evidence.
 *
 * Static string targets are recorded as static; anything computed (a template
 * with expressions, a variable) is recorded with targetStatic = false. URLs
 * are never guessed.
 */

const MAX_NAVIGATIONS = 40;

function staticString(
    node: Node | null | undefined
): { value: string; isStatic: boolean } {

    if (!node) {
        return { value: "", isStatic: false };
    }

    if (node.type === "StringLiteral") {
        return { value: node.value, isStatic: true };
    }

    if (node.type === "TemplateLiteral") {
        if (node.expressions.length === 0) {
            return { value: node.quasis[0]?.value.cooked ?? "", isStatic: true };
        }
        /*
         * Parameterize dynamic template URLs like `/orders/${id}` into
         * `/orders/:param` when the template starts with `/` or `http` so
         * route-table and API stitching can match them deterministically.
         */
        const first = node.quasis[0]?.value.cooked ?? "";
        if (first.startsWith("/") || /^https?:\/\//i.test(first)) {
            const combined = node.quasis
                .map((q, idx) =>
                    idx < node.expressions.length
                        ? `${q.value.cooked ?? ""}:param`
                        : q.value.cooked ?? ""
                )
                .join("");
            return { value: combined, isStatic: false };
        }
        return { value: "", isStatic: false };
    }

    return { value: "", isStatic: false };
}

function jsxAttributeString(
    attributes: JSXOpeningElement["attributes"],
    name: string
): { value: string; isStatic: boolean } | null {

    for (const attribute of attributes) {

        if (attribute.type !== "JSXAttribute") {
            continue;
        }

        if (
            attribute.name.type !== "JSXIdentifier" ||
            attribute.name.name !== name
        ) {
            continue;
        }

        const value = attribute.value;

        if (value && value.type === "JSXExpressionContainer") {
            return staticString(value.expression);
        }

        return staticString(value);
    }

    return null;
}

function jsxTagName(name: JSXOpeningElement["name"]): string | null {

    if (name.type === "JSXIdentifier") {
        return name.name;
    }

    if (name.type === "JSXMemberExpression") {
        return name.property.type === "JSXIdentifier"
            ? name.property.name
            : null;
    }

    return null;
}

function hasBooleanAttribute(
    attributes: JSXOpeningElement["attributes"],
    name: string
): boolean {

    for (const attribute of attributes) {

        if (attribute.type !== "JSXAttribute") {
            continue;
        }

        if (
            attribute.name.type !== "JSXIdentifier" ||
            attribute.name.name !== name
        ) {
            continue;
        }

        const value = attribute.value;

        if (value === null || value === undefined) {
            return true;
        }

        return (
            value.type === "JSXExpressionContainer" &&
            value.expression.type === "BooleanLiteral" &&
            value.expression.value === true
        );
    }

    return false;
}

/*
 * The component a route renders is written as `element={<Page/>}` (v6),
 * `Component={Page}` (v6.4 data router) or `component={Page}` (v5). Reading
 * it is what makes a URL resolvable back to the page entity it shows.
 */
function componentNameFromExpression(
    node: Node | null | undefined
): string | null {

    if (!node) {
        return null;
    }

    if (node.type === "Identifier") {
        return node.name;
    }

    if (node.type === "JSXElement") {
        return jsxTagName(node.openingElement.name);
    }

    return null;
}

function jsxComponentName(
    attributes: JSXOpeningElement["attributes"]
): string | null {

    for (const attribute of attributes) {

        if (attribute.type !== "JSXAttribute") {
            continue;
        }

        if (
            attribute.name.type !== "JSXIdentifier" ||
            !["element", "Component", "component"].includes(attribute.name.name)
        ) {
            continue;
        }

        const value = attribute.value;
        const expression =
            value && value.type === "JSXExpressionContainer"
                ? value.expression
                : value;

        const name = componentNameFromExpression(expression);

        if (name) {
            return name;
        }
    }

    return null;
}

function joinPath(base: string, child: string): string {

    if (child === "") {
        return base === "" ? "/" : base;
    }

    if (child.startsWith("/")) {
        return child;
    }

    const left = base === "/" ? "" : base.replace(/\/+$/, "");

    return `${left}/${child}`;
}

export function extractNavigations(
    ast: File,
    filePath: string
): NavigationEvidence[] {

    const navigations: NavigationEvidence[] = [];
    const seen = new Set<string>();

    const add = (entry: Omit<NavigationEvidence, "filePath">): void => {

        if (navigations.length >= MAX_NAVIGATIONS) {
            return;
        }

        const key = `${entry.kind}:${entry.line}:${entry.targetPath}`;

        if (seen.has(key)) {
            return;
        }

        seen.add(key);
        navigations.push({ ...entry, filePath });
    };

    traverse(ast, {

        JSXOpeningElement(path) {

            const tag = jsxTagName(path.node.name);

            if (tag === "Route") {

                const attribute = jsxAttributeString(
                    path.node.attributes,
                    "path"
                );
                const isIndex = hasBooleanAttribute(
                    path.node.attributes,
                    "index"
                );

                /* An index route serves the parent path with no path="" of
                 * its own; record it as "/" rather than dropping it. */
                if (attribute || isIndex) {
                    add({
                        kind: "route-def",
                        targetPath: attribute?.value ?? "/",
                        targetStatic: attribute ? attribute.isStatic : true,
                        componentName: jsxComponentName(path.node.attributes),
                        callerId: enclosingCallableId(path, filePath),
                        line: path.node.loc?.start.line ?? 0,
                        column: path.node.loc?.start.column
                    });
                }

                return;
            }

            if (tag === "Link" || tag === "NavLink") {

                const attribute = jsxAttributeString(
                    path.node.attributes,
                    "to"
                );

                if (attribute) {
                    add({
                        kind: "link",
                        targetPath: attribute.value,
                        targetStatic: attribute.isStatic,
                        componentName: null,
                        callerId: enclosingCallableId(path, filePath),
                        line: path.node.loc?.start.line ?? 0,
                        column: path.node.loc?.start.column
                    });
                }
            }
        },

        CallExpression(path) {

            const callee = path.node.callee;
            const args = path.node.arguments;

            /* navigate("/x") */
            if (callee.type === "Identifier" && callee.name === "navigate") {

                const target = staticString(args[0]);

                add({
                    kind: "navigate",
                    targetPath: target.value,
                    targetStatic: target.isStatic,
                    componentName: null,
                    callerId: enclosingCallableId(path, filePath),
                    line: path.node.loc?.start.line ?? 0,
                    column: path.node.loc?.start.column
                });

                return;
            }

            /* history.push("/x") / router.replace("/x") */
            if (
                callee.type === "MemberExpression" &&
                callee.property.type === "Identifier" &&
                (callee.property.name === "push" ||
                    callee.property.name === "replace")
            ) {

                const objectName =
                    callee.object.type === "Identifier"
                        ? callee.object.name
                        : null;

                if (
                    objectName === "history" ||
                    objectName === "navigate" ||
                    objectName === "router"
                ) {
                    const target = staticString(args[0]);

                    add({
                        kind: "navigate",
                        targetPath: target.value,
                        targetStatic: target.isStatic,
                        componentName: null,
                        callerId: enclosingCallableId(path, filePath),
                        line: path.node.loc?.start.line ?? 0,
                        column: path.node.loc?.start.column
                    });
                }

                return;
            }

            /* createBrowserRouter([{ path: "/x", element: … }]) */
            if (
                callee.type === "Identifier" &&
                callee.name === "createBrowserRouter"
            ) {

                const array = args[0];

                if (!array || array.type !== "ArrayExpression") {
                    return;
                }

                const collectRouteObject = (
                    object: ObjectExpression,
                    base: string
                ): void => {

                    let pathValue: { value: string; isStatic: boolean } | null =
                        null;
                    let isIndex = false;
                    let component: string | null = null;
                    let children: ArrayExpression | null = null;

                    for (const property of object.properties) {

                        if (property.type !== "ObjectProperty") {
                            continue;
                        }

                        const key =
                            property.key.type === "Identifier"
                                ? property.key.name
                                : property.key.type === "StringLiteral"
                                  ? property.key.value
                                  : null;

                        if (key === "path") {
                            pathValue = staticString(property.value);
                        } else if (key === "index") {
                            isIndex =
                                property.value.type === "BooleanLiteral" &&
                                property.value.value === true;
                        } else if (
                            key === "element" ||
                            key === "Component" ||
                            key === "component"
                        ) {
                            component = componentNameFromExpression(
                                property.value
                            );
                        } else if (
                            key === "children" &&
                            property.value.type === "ArrayExpression"
                        ) {
                            children = property.value;
                        }
                    }

                    const fullPath =
                        pathValue && pathValue.isStatic
                            ? joinPath(base, pathValue.value)
                            : isIndex
                              ? base
                              : null;

                    if (fullPath !== null) {
                        add({
                            kind: "route-def",
                            targetPath: fullPath,
                            targetStatic: true,
                            componentName: component,
                            callerId: null,
                            line: object.loc?.start.line ?? 0,
                            column: object.loc?.start.column
                        });
                    }

                    for (const child of children?.elements ?? []) {
                        if (child && child.type === "ObjectExpression") {
                            collectRouteObject(child, fullPath ?? base);
                        }
                    }
                };

                for (const element of array.elements) {

                    if (!element || element.type !== "ObjectExpression") {
                        continue;
                    }

                    collectRouteObject(element, "/");
                }
            }
        }
    });

    return navigations.sort((a, b) => a.line - b.line);
}
