import { Router } from "express";

import { flowSchema } from "../contracts/flow.contract";
import { requireAuth } from "../middleware/auth.middleware";
import { requireOwnedRepository } from "../middleware/ownership.middleware";
import { fetchGraph } from "../services/graph.service";
import { readFlowResult } from "../services/flows/flow.store";

const router = Router();

router.get(
    "/flows",
    requireAuth,
    requireOwnedRepository,
    async (request, response, next) => {
        try {
            const stored = await readFlowResult(
                request.repository!.id,
                request.user!.id
            );
            const flows = stored?.flows ?? [];
            response.json({
                repositoryId: request.repository!.id,
                count: flows.length,
                unsupportedReason: stored?.stats.unsupportedReason ?? null,
                flows: flows.map((flow) => ({
                    id: flow.id,
                    title: flow.title,
                    actor: flow.actor,
                    summary: flow.summary,
                    layers: flow.layers,
                    score: flow.score,
                    gapCount: flow.stats.gapCount,
                    group: flow.group
                }))
            });
        } catch (error) {
            next(error);
        }
    }
);

router.get(
    "/flows/:flowId",
    requireAuth,
    requireOwnedRepository,
    async (request, response, next) => {
        try {
            const stored = await readFlowResult(
                request.repository!.id,
                request.user!.id
            );
            const flow = stored?.flows.find((item) => item.id === request.params.flowId);
            if (!flow) {
                response.status(404).json({ error: "Not found" });
                return;
            }
            const parsed = flowSchema.safeParse(flow);
            if (!parsed.success) {
                response.status(500).json({ error: "Stored flow failed validation." });
                return;
            }
            response.json(parsed.data);
        } catch (error) {
            next(error);
        }
    }
);

async function entityRelations(
    request: Parameters<typeof requireOwnedRepository>[0],
    response: Parameters<typeof requireOwnedRepository>[1],
    next: Parameters<typeof requireOwnedRepository>[2]
) {
        try {
            const graph = await fetchGraph(request.repository!.id);
            const fromQuery = request.query.entityId;
            const entityId = request.params.entityId
                || (typeof fromQuery === "string" ? fromQuery : "");
            const uses = (graph.relationships ?? [])
                .filter((item) => item.source === entityId)
                .slice(0, 15);
            const usedBy = (graph.relationships ?? [])
                .filter((item) => item.target === entityId)
                .slice(0, 15);
            const nodeOf = (id: string | null) =>
                graph.nodes.find((node) => node.id === id);
            response.json({
                uses: uses.map((item) => ({
                    id: item.target,
                    file: nodeOf(item.target)?.filePath ?? "",
                    symbol: nodeOf(item.target)?.name ?? ""
                })),
                usedBy: usedBy.map((item) => ({
                    id: item.source,
                    file: nodeOf(item.source)?.filePath ?? "",
                    symbol: nodeOf(item.source)?.name ?? ""
                }))
            });
        } catch (error) {
            next(error);
        }
}

router.get("/entities/relations", requireAuth, requireOwnedRepository, entityRelations);
router.get("/entities/:entityId/relations", requireAuth, requireOwnedRepository, entityRelations);

router.get(
    "/repositories/:repositoryId/summary",
    requireAuth,
    requireOwnedRepository,
    (request, response) => {
        response.json({
            repositoryId: request.repository!.id,
            summary: request.repository!.summary ?? null
        });
    }
);

export default router;
