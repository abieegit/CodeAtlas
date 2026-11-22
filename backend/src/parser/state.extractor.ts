import traverse from "@babel/traverse";

import { File } from "@babel/types";

import { StateOperationEvidence } from "../models/graph.types";

import { enclosingCallableId } from "./callable";

/*
 * Build 08 — supported local React state operations.
 *
 * Only `const [x, setX] = useState(...)` (init), calls to the matching setter
 * (write) and references to the state value inside a callable (read) are
 * recorded. This is local evidence, not data-flow analysis: nothing is
 * propagated across components or functions.
 */

const MAX_STATE_OPERATIONS = 60;

export function extractStateOperations(
    ast: File,
    filePath: string
): StateOperationEvidence[] {

    const operations: StateOperationEvidence[] = [];
    const setters = new Map<string, string>();
    const stateNames = new Set<string>();
    const seen = new Set<string>();

    const add = (entry: Omit<StateOperationEvidence, "filePath">): void => {

        if (operations.length >= MAX_STATE_OPERATIONS) {
            return;
        }

        const key = `${entry.kind}:${entry.stateName}:${entry.line}:${
            entry.setterName ?? ""
        }`;

        if (seen.has(key)) {
            return;
        }

        seen.add(key);
        operations.push({ ...entry, filePath });
    };

    /* Pass 1 — useState declarations. */
    traverse(ast, {

        VariableDeclarator(path) {

            const id = path.node.id;
            const init = path.node.init;

            if (id.type !== "ArrayPattern") {
                return;
            }

            if (
                !init ||
                init.type !== "CallExpression" ||
                init.callee.type !== "Identifier" ||
                init.callee.name !== "useState"
            ) {
                return;
            }

            const stateElement = id.elements[0];

            if (!stateElement || stateElement.type !== "Identifier") {
                return;
            }

            const stateName = stateElement.name;
            const setterElement = id.elements[1];
            const setterName =
                setterElement && setterElement.type === "Identifier"
                    ? setterElement.name
                    : null;

            stateNames.add(stateName);
            if (setterName) {
                setters.set(setterName, stateName);
            }

            add({
                kind: "init",
                stateName,
                setterName,
                callerId: enclosingCallableId(path, filePath),
                line: path.node.loc?.start.line ?? 0,
                column: path.node.loc?.start.column
            });
        }
    });

    /* Pass 2 — setter writes and state reads. */
    traverse(ast, {

        CallExpression(path) {

            const callee = path.node.callee;

            if (callee.type !== "Identifier") {
                return;
            }

            const stateName = setters.get(callee.name);

            if (!stateName) {
                return;
            }

            add({
                kind: "write",
                stateName,
                setterName: callee.name,
                callerId: enclosingCallableId(path, filePath),
                line: path.node.loc?.start.line ?? 0,
                column: path.node.loc?.start.column
            });
        },

        Identifier(path) {

            if (!stateNames.has(path.node.name)) {
                return;
            }

            const parent = path.parent;

            /* Exclude the destructuring, the setter callee and property keys. */
            if (
                parent.type === "ArrayPattern" &&
                parent.elements.includes(path.node)
            ) {
                return;
            }

            if (parent.type === "VariableDeclarator" && parent.id === path.node) {
                return;
            }

            if (parent.type === "CallExpression" && parent.callee === path.node) {
                return;
            }

            if (
                parent.type === "MemberExpression" &&
                parent.property === path.node &&
                !parent.computed
            ) {
                return;
            }

            if (
                parent.type === "ObjectProperty" &&
                parent.key === path.node &&
                !parent.computed
            ) {
                return;
            }

            if (
                parent.type === "ObjectMethod" &&
                parent.key === path.node &&
                !parent.computed
            ) {
                return;
            }

            const callerId = enclosingCallableId(path, filePath);

            if (!callerId) {
                return;
            }

            add({
                kind: "read",
                stateName: path.node.name,
                setterName: null,
                callerId,
                line: path.node.loc?.start.line ?? 0,
                column: path.node.loc?.start.column
            });
        }
    });

    return operations.sort((a, b) => a.line - b.line);
}
