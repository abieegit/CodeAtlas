import * as fs from "fs";
import * as path from "path";

import traverse from "@babel/traverse";
import { File } from "@babel/types";

import {
    findSourceFiles
} from "./repository.service";

import {
    parseFile
} from "../parser/ast.parser";

import {
    extractEntities
} from "../parser/entity.extractor";

import {
    extractRelationships,
    RelationshipCollector,
    RelationshipContext
} from "../parser/relationship.extractor";

import {
    buildGraph
} from "../parser/graph.builder";

import {
    annotateScope
} from "./scope.service";

import {
    createSymbolResolver
} from "../parser/symbol.resolver";

import { resolveModule } from "../parser/module-resolver";

import { extractControlFlowUnits } from "../parser/control-flow.extractor";

import { extractBoundaries } from "../parser/boundary.extractor";

import { extractUiEvents } from "../parser/ui-event.extractor";
import { extractNavigations } from "../parser/navigation.extractor";
import { extractDatabaseOperations } from "../parser/database.extractor";
import { extractStateOperations } from "../parser/state.extractor";
import {
    extractTier1,
    linkRtkRequests,
    RtkEndpoint,
    stringConstants
} from "../parser/tier1.extractor";

import {
    GraphData,
    GraphNode,
    GraphRelationship,
    UnresolvedCall
} from "../models/graph.types";

interface ParsedFile {
    context: RelationshipContext;
    ast: File;
    source: string;
    unresolved: UnresolvedCall[];
    selfCalls: number[];
}

/**
 * Analyzes a repository and returns its knowledge graph.
 *
 * Physical filesystem paths are kept separate from the
 * repository-relative paths used in graph ids. A single unparsable
 * file is skipped rather than aborting the whole analysis.
 */
export function analyzeRepository(
    repositoryPath: string,
    repositoryName?: string,
    onFile?: (done: number, total: number) => void
): GraphData {

    const repositoryRoot = path.resolve(repositoryPath);
    const resolvedRepositoryName =
        repositoryName ?? path.basename(repositoryRoot);

    const relativeFiles = findSourceFiles(repositoryRoot);

    const allEntities: GraphNode[] = [];
    const parsedFiles: ParsedFile[] = [];

    /*
     * ------------------------------------------------
     * PHASE 1 / 2
     * Parse repository files
     * ------------------------------------------------
     */

    for (let fileIndex = 0; fileIndex < relativeFiles.length; fileIndex += 1) {
        const relativeFile = relativeFiles[fileIndex];
        if (onFile && (fileIndex % 25 === 0 || fileIndex === relativeFiles.length - 1)) {
            onFile(fileIndex + 1, relativeFiles.length);
        }

        const absoluteFilePath =
            path.resolve(
                path.join(repositoryRoot, relativeFile)
            );

        try {

            const ast = parseFile(absoluteFilePath);

            /*
             * Function entities capture a compact source snippet so the
             * analysis features can describe the real implementation
             * without the uploaded ZIP.
             */
            const source = fs.readFileSync(absoluteFilePath, "utf8");

            allEntities.push(
                ...extractEntities(ast, relativeFile, source)
            );

            parsedFiles.push({
                context: {
                    filePath: relativeFile,
                    absoluteFilePath,
                    repositoryRoot,
                    source
                },
                ast,
                source,
                unresolved: [],
                selfCalls: []
            });

        } catch (error) {

            console.warn(
                `[analysis] Skipping ${relativeFile}: ${(error as Error).message}`
            );
        }
    }

    /*
     * ------------------------------------------------
     * PHASE 2
     * Build the TypeScript program for symbol resolution
     * ------------------------------------------------
     */

    const absoluteSourceFiles = parsedFiles.map(
        (parsedFile) => parsedFile.context.absoluteFilePath
    );

    const symbolResolver =
        createSymbolResolver(
            repositoryRoot,
            absoluteSourceFiles
        );

    /*
     * ------------------------------------------------
     * PHASE 3
     * Extract relationships
     * ------------------------------------------------
     */

    const allRelationships: GraphRelationship[] = [];

    for (const parsedFile of parsedFiles) {

        const collector: RelationshipCollector = {
            unresolved: parsedFile.unresolved,
            selfCalls: parsedFile.selfCalls
        };

        try {

            allRelationships.push(
                ...extractRelationships(
                    parsedFile.ast,
                    parsedFile.context,
                    allEntities,
                    symbolResolver,
                    collector
                )
            );

        } catch (error) {

            console.warn(
                `[analysis] Relationship extraction failed for ${parsedFile.context.filePath}: ${(error as Error).message}`
            );
        }
    }

    /*
     * ------------------------------------------------
     * PHASE 3b
     * Workflow evidence (control flow + HTTP boundaries)
     *
     * Attached to File nodes as a bounded property so no new
     * node or relationship type enters the graph, and every
     * existing consumer keeps working unchanged.
     * ------------------------------------------------
     */

    const callableIds = new Set(
        allEntities
            .filter(
                (entity) =>
                    entity.type === "Function" || entity.type === "Method"
            )
            .map((entity) => entity.id)
    );

    const nodesById = new Map(
        allEntities.map((entity) => [entity.id, entity])
    );

    const constantsByFile = new Map<string, Map<string, string>>();
    for (const parsedFile of parsedFiles) {
        constantsByFile.set(
            parsedFile.context.filePath,
            stringConstants(parsedFile.ast)
        );
    }

    const endpoints = new Map<string, RtkEndpoint>();
    const ambiguousEndpoints = new Set<string>();

    for (const parsedFile of parsedFiles) {

        const fileNode = nodesById.get(
            `file:${parsedFile.context.filePath}`
        );

        if (!fileNode) {
            continue;
        }

        try {

            const boundaries = extractBoundaries(
                parsedFile.ast,
                parsedFile.context.filePath,
                {
                    entityIds: callableIds,
                    resolveImport: (specifier: string) =>
                        resolveModule(
                            parsedFile.context.absoluteFilePath,
                            specifier,
                            parsedFile.context.repositoryRoot
                        )
                }
            );

            const uiEvents = extractUiEvents(
                parsedFile.ast,
                parsedFile.context.filePath,
                callableIds
            );
            const navigations = extractNavigations(
                parsedFile.ast,
                parsedFile.context.filePath
            );
            const dbOperations = extractDatabaseOperations(
                parsedFile.ast,
                parsedFile.context.filePath
            );
            const stateOperations = extractStateOperations(
                parsedFile.ast,
                parsedFile.context.filePath
            );
            const constants = constantsForFile(
                parsedFile,
                constantsByFile
            );
            const tier1 = extractTier1(
                parsedFile.ast,
                parsedFile.context.filePath,
                constants
            );
            for (const endpoint of tier1.endpoints) {
                const existing = endpoints.get(endpoint.name);
                if (existing && (existing.url !== endpoint.url || existing.method !== endpoint.method)) {
                    ambiguousEndpoints.add(endpoint.name);
                } else {
                    endpoints.set(endpoint.name, endpoint);
                }
            }
            const hasBuild08Evidence =
                uiEvents.length +
                    navigations.length +
                    dbOperations.length +
                    stateOperations.length >
                0;

            fileNode.workflowEvidence = {
                routes: boundaries.routes,
                requests: [...boundaries.requests, ...tier1.requests],
                mounts: boundaries.mounts,
                units: extractControlFlowUnits(
                    parsedFile.ast,
                    parsedFile.context.filePath,
                    parsedFile.source,
                    callableIds
                ),
                unresolved: parsedFile.unresolved,
                selfCalls: parsedFile.selfCalls,
                external: boundaries.external,
                truncated: boundaries.truncated,
                /* Build 08 evidence — schemaVersion only when it exists. */
                uiEvents,
                navigations: [...navigations, ...tier1.navigations],
                dbOperations: [...dbOperations, ...tier1.dbOperations],
                stateOperations,
                externalCalls: tier1.externalCalls,
                packages: tier1.packages,
                schemaVersion: hasBuild08Evidence || tier1.packages.length > 0 ? 3 : undefined
            };

        } catch (error) {

            console.warn(
                `[analysis] Workflow evidence failed for ${parsedFile.context.filePath}: ${(error as Error).message}`
            );
        }
    }

    for (const name of ambiguousEndpoints) {
        endpoints.delete(name);
    }

    for (const parsedFile of parsedFiles) {
        const fileNode = nodesById.get(`file:${parsedFile.context.filePath}`);
        if (!fileNode?.workflowEvidence) {
            continue;
        }
        const linked = linkRtkRequests(
            parsedFile.ast,
            parsedFile.context.filePath,
            endpoints
        );
        const seen = new Set(
            fileNode.workflowEvidence.requests.map(
                (request) => `${request.callerId}|${request.method}|${request.url}|${request.line}`
            )
        );
        for (const request of linked) {
            const key = `${request.callerId}|${request.method}|${request.url}|${request.line}`;
            if (!seen.has(key)) {
                fileNode.workflowEvidence.requests.push(request);
                seen.add(key);
            }
        }
    }

    /*
     * ------------------------------------------------
     * PHASE 4
     * Validate + assemble the final graph
     * ------------------------------------------------
     */

    return annotateScope(
        buildGraph(
            allEntities,
            allRelationships,
            resolvedRepositoryName
        )
    );
}

function constantsForFile(
    parsedFile: ParsedFile,
    constantsByFile: Map<string, Map<string, string>>
): Map<string, string> {
    const merged = new Map(constantsByFile.get(parsedFile.context.filePath) ?? []);
    traverse(parsedFile.ast, {
        ImportDeclaration(path) {
            const resolved = resolveModule(
                parsedFile.context.absoluteFilePath,
                path.node.source.value,
                parsedFile.context.repositoryRoot
            );
            const exported = resolved ? constantsByFile.get(resolved) : undefined;
            if (!exported) {
                return;
            }
            for (const specifier of path.node.specifiers) {
                if (specifier.type !== "ImportSpecifier" || specifier.imported.type !== "Identifier") {
                    continue;
                }
                const value = exported.get(specifier.imported.name);
                if (value) {
                    merged.set(specifier.local.name, value);
                }
            }
        }
    });
    return merged;
}
