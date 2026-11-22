import traverse from "@babel/traverse";

import { File } from "@babel/types";

import { UiEventEvidence } from "../models/graph.types";

import { enclosingCallableId } from "./callable";

/*
 * Build 08 — supported UI event bindings in JSX/TSX.
 *
 * Only a fixed, explicit handler allow-list is recorded, and a handler id is
 * emitted only when the referenced function actually exists as an entity in
 * this file. Inline arrow handlers are recorded with handlerId = null (the
 * binding is real; the callable is not addressable), never guessed.
 */

const SUPPORTED_HANDLERS = new Set([
    "onClick",
    "onSubmit",
    "onChange",
    "onBlur",
    "onFocus",
    "onInput",
    "onKeyDown",
    "onKeyUp",
    "onDoubleClick"
]);

const MAX_UI_EVENTS = 60;

function componentNameOf(
    path: Parameters<typeof enclosingCallableId>[0],
    filePath: string
): string | null {

    const id = enclosingCallableId(path, filePath);

    if (!id) {
        return null;
    }

    const parts = id.split(":");
    return parts[parts.length - 1] ?? null;
}

export function extractUiEvents(
    ast: File,
    filePath: string,
    entityIds: Set<string>
): UiEventEvidence[] {

    const events: UiEventEvidence[] = [];
    const seen = new Set<string>();

    traverse(ast, {

        JSXOpeningElement(path) {

            if (events.length >= MAX_UI_EVENTS) {
                return;
            }

            const componentName = componentNameOf(path, filePath);

            for (const attribute of path.node.attributes) {

                if (attribute.type !== "JSXAttribute") {
                    continue;
                }

                if (
                    attribute.name.type !== "JSXIdentifier" ||
                    !SUPPORTED_HANDLERS.has(attribute.name.name)
                ) {
                    continue;
                }

                const handler = attribute.name.name;
                const value = attribute.value;

                let handlerName: string | null = null;
                let handlerId: string | null = null;

                if (value && value.type === "JSXExpressionContainer") {

                    const expression = value.expression;

                    if (expression.type === "Identifier") {

                        handlerName = expression.name;

                    } else if (
                        expression.type === "MemberExpression" &&
                        expression.property.type === "Identifier"
                    ) {

                        handlerName = expression.property.name;
                    }

                    if (handlerName) {
                        const candidate = `function:${filePath}:${handlerName}`;
                        if (entityIds.has(candidate)) {
                            handlerId = candidate;
                        }
                    }
                }

                const line =
                    attribute.loc?.start.line ??
                    path.node.loc?.start.line ??
                    0;
                const column =
                    attribute.loc?.start.column ??
                    path.node.loc?.start.column;

                const key = `${handler}:${line}:${handlerName ?? ""}`;

                if (seen.has(key)) {
                    continue;
                }
                seen.add(key);

                events.push({
                    handler,
                    handlerName,
                    handlerId,
                    componentName,
                    filePath,
                    line,
                    column
                });

                if (events.length >= MAX_UI_EVENTS) {
                    return;
                }
            }
        }
    });

    return events.sort((a, b) => a.line - b.line);
}
