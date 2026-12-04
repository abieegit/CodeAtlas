import { NextFunction, Request, Response } from "express";

import { fetchGraph } from "../services/graph.service";
import { findRepositoryForUser } from "../services/repositories.service";
import { buildJourneys } from "../services/workflow/journey.service";
import {
    presentJourney,
    presentJourneysBatch
} from "../services/workflow/journey-presentation.service";
import { LlmError } from "../services/analysis/llm.client";

/**
 * Build 8.2 — journey API. Ownership is enforced here (the service-role client
 * bypasses RLS, so every lookup is scoped to the verified user id).
 */

function repositoryIdOf(request: Request): string {

    if (typeof request.query.repositoryId === "string") {
        return request.query.repositoryId;
    }

    return typeof request.query.repository === "string"
        ? request.query.repository
        : "";
}

function journeyIdOf(request: Request): string {
    return typeof request.params.journeyId === "string"
        ? request.params.journeyId
        : "";
}

function evidenceVersionOf(graph: {
    nodes: Array<{ workflowEvidence?: { schemaVersion?: number } }>;
}): "v2" | "v1" | "none" {

    if (graph.nodes.some((node) => node.workflowEvidence?.schemaVersion === 2)) {
        return "v2";
    }

    return graph.nodes.some((node) => node.workflowEvidence) ? "v1" : "none";
}

export async function listJourneys(
    request: Request,
    response: Response,
    next: NextFunction
): Promise<void> {

    try {

        const userId = request.user?.id;

        if (!userId) {
            response.status(401).json({ error: "Missing bearer token" });
            return;
        }

        const repositoryId = repositoryIdOf(request);

        if (repositoryId === "") {
            response.status(400).json({
                error: "The ?repositoryId=<id> query parameter is required."
            });
            return;
        }

        const repository = await findRepositoryForUser(repositoryId, userId);

        if (!repository) {
            response.status(404).json({ error: "No such repository." });
            return;
        }

        const graph = await fetchGraph(repositoryId);
        const deterministic = buildJourneys(repository.name, graph);
        const journeys = await presentJourneysBatch(repositoryId, deterministic);

        response.json({
            repository: repository.name,
            repositoryId,
            evidenceVersion: evidenceVersionOf(graph),
            count: journeys.length,
            journeys
        });

    } catch (error) {
        next(error);
    }
}

export async function getJourney(
    request: Request,
    response: Response,
    next: NextFunction
): Promise<void> {

    try {

        const userId = request.user?.id;

        if (!userId) {
            response.status(401).json({ error: "Missing bearer token" });
            return;
        }

        const repositoryId = repositoryIdOf(request);
        const journeyId = journeyIdOf(request);

        if (repositoryId === "" || journeyId === "") {
            response.status(400).json({
                error: "A repositoryId and a journey id are required."
            });
            return;
        }

        const repository = await findRepositoryForUser(repositoryId, userId);

        if (!repository) {
            response.status(404).json({ error: "No such repository." });
            return;
        }

        const graph = await fetchGraph(repositoryId);
        const journey = buildJourneys(repository.name, graph).find(
            (entry) => entry.id === journeyId
        );

        if (!journey) {
            response.status(404).json({ error: "No such journey." });
            return;
        }

        response.json(journey);

    } catch (error) {
        next(error);
    }
}

/**
 * POST /api/journeys/<journeyId>/explain?repositoryId=<id>
 *
 * Build 8.2 — validated, non-structural business-language presentation.
 * Falls back to deterministic text when the model is unavailable.
 */
export async function postJourneyExplanation(
    request: Request,
    response: Response,
    next: NextFunction
): Promise<void> {

    try {

        const userId = request.user?.id;

        if (!userId) {
            response.status(401).json({ error: "Missing bearer token" });
            return;
        }

        const repositoryId = repositoryIdOf(request);
        const journeyId = journeyIdOf(request);

        if (repositoryId === "" || journeyId === "") {
            response.status(400).json({
                error: "A repositoryId and a journey id are required."
            });
            return;
        }

        const repository = await findRepositoryForUser(repositoryId, userId);

        if (!repository) {
            response.status(404).json({ error: "No such repository." });
            return;
        }

        const graph = await fetchGraph(repositoryId);
        const journey = buildJourneys(repository.name, graph).find(
            (entry) => entry.id === journeyId
        );

        if (!journey) {
            response.status(404).json({ error: "No such journey." });
            return;
        }

        response.json(await presentJourney(repository.name, journey));

    } catch (error) {

        if (error instanceof LlmError) {
            response.status(error.status).json({ error: error.message });
            return;
        }

        next(error);
    }
}
