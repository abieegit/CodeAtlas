import traverse from "@babel/traverse";

import { File } from "@babel/types";

import { DbOperationEvidence } from "../models/graph.types";

import { enclosingCallableId } from "./callable";

/*
 * Build 08 — supported database operations (Mongoose / MongoDB style).
 *
 * Deliberately conservative so that `array.find(...)`, `map.create(...)` and
 * other unrelated methods are NOT reported as database access:
 *   - the receiver must be a capitalised identifier (a model) or a binding
 *     created by `mongoose.model(...)` → modelResolved = true; or
 *   - `this.save/deleteOne/updateOne/remove` inside a callable → ambiguous
 *     (modelResolved = false), kept and marked.
 * Anything else is ignored. Nothing is fabricated.
 */

const MAX_DB_OPERATIONS = 60;

const METHOD_OPERATION: Record<
    string,
    DbOperationEvidence["operation"]
> = {
    find: "read",
    findOne: "read",
    findById: "read",
    countDocuments: "read",
    exists: "read",
    create: "create",
    insertOne: "create",
    insertMany: "create",
    save: "save",
    updateOne: "update",
    updateMany: "update",
    findByIdAndUpdate: "update",
    findOneAndUpdate: "update",
    replaceOne: "update",
    deleteOne: "delete",
    deleteMany: "delete",
    findByIdAndDelete: "delete",
    findOneAndDelete: "delete"
};

/** Methods that also make sense when called on `this` inside a callable. */
const INSTANCE_METHODS = new Set(["save", "deleteOne", "updateOne"]);

export function extractDatabaseOperations(
    ast: File,
    filePath: string
): DbOperationEvidence[] {

    const operations: DbOperationEvidence[] = [];
    const seen = new Set<string>();

    /* Model bindings: const User = mongoose.model("User", schema), etc. */
    const knownModels = new Set<string>();
    const instances = new Map<string, string>();

    traverse(ast, {

        CallExpression(path) {

            const callee = path.node.callee;

            if (
                callee.type === "MemberExpression" &&
                callee.property.type === "Identifier" &&
                callee.property.name === "model"
            ) {
                const first = path.node.arguments[0];

                if (first && first.type === "StringLiteral") {
                    knownModels.add(first.value);
                }
            }
        },

        VariableDeclarator(path) {

            const init = path.node.init;

            if (
                init &&
                init.type === "CallExpression" &&
                init.callee.type === "MemberExpression" &&
                init.callee.property.type === "Identifier" &&
                init.callee.property.name === "model" &&
                path.node.id.type === "Identifier"
            ) {
                knownModels.add(path.node.id.name);
            }

            if (
                init &&
                init.type === "NewExpression" &&
                init.callee.type === "Identifier" &&
                /^[A-Z]/.test(init.callee.name) &&
                path.node.id.type === "Identifier"
            ) {
                instances.set(path.node.id.name, init.callee.name);
            }
        }
    });

    traverse(ast, {

        CallExpression(path) {

            if (operations.length >= MAX_DB_OPERATIONS) {
                return;
            }

            const callee = path.node.callee;

            if (
                callee.type !== "MemberExpression" ||
                callee.property.type !== "Identifier"
            ) {
                return;
            }

            const method = callee.property.name;

            if (!(method in METHOD_OPERATION)) {
                return;
            }

            const receiver = callee.object;

            let model: string | null = null;
            let modelResolved = false;
            let classified = false;

            if (receiver.type === "Identifier") {

                if (/^[A-Z]/.test(receiver.name) || knownModels.has(receiver.name)) {
                    model = receiver.name;
                    modelResolved = true;
                    classified = true;
                } else if (instances.has(receiver.name) && INSTANCE_METHODS.has(method)) {
                    model = instances.get(receiver.name) ?? null;
                    modelResolved = true;
                    classified = true;
                }

            } else if (
                receiver.type === "ThisExpression" &&
                INSTANCE_METHODS.has(method)
            ) {
                model = null;
                modelResolved = false;
                classified = true;
            }

            if (!classified) {
                return;
            }

            const line =
                callee.loc?.start.line ??
                path.node.loc?.start.line ??
                0;
            const column = callee.loc?.start.column;
            const key = `${method}:${line}`;

            if (seen.has(key)) {
                return;
            }
            seen.add(key);

            operations.push({
                operation: METHOD_OPERATION[method],
                method,
                model,
                modelResolved,
                callerId: enclosingCallableId(path, filePath),
                filePath,
                line,
                column
            });
        }
    });

    return operations.sort((a, b) => a.line - b.line);
}
