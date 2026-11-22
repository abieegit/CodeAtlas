import traverse from "@babel/traverse";

import {
    File,
    JSXOpeningElement,
    Node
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
        return node.expressions.length === 0
            ? { value: node.quasis[0]?.value.cooked ?? "", isStatic: true }
            : { value: "", isStatic: false };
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

                if (attribute) {
                    add({
                        kind: "route-def",
                        targetPath: attribute.value,
                        targetStatic: attribute.isStatic,
                        componentName: jsxTagName(path.node.name),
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

                for (const element of array.elements) {

                    if (!element || element.type !== "ObjectExpression") {
                        continue;
                    }

                    for (const property of element.properties) {

                        if (
                            property.type !== "ObjectProperty" ||
                            property.key.type !== "Identifier" ||
                            property.key.name !== "path"
                        ) {
                            continue;
                        }

                        const target = staticString(property.value);

                        add({
                            kind: "route-def",
                            targetPath: target.value,
                            targetStatic: target.isStatic,
                            componentName: null,
                            callerId: null,
                            line: property.loc?.start.line ?? 0,
                            column: property.loc?.start.column
                        });
                    }
                }
            }
        }
    });

    return navigations.sort((a, b) => a.line - b.line);
}
