import { Router } from "express";

import { requireAuth } from "../middleware/auth.middleware";
import { requireOwnedRepository } from "../middleware/ownership.middleware";
import {
    checkImpact,
    exportImpact,
    loadImpact,
    understandRequirement
} from "../services/impact/impact.service";

const router = Router();

router.get("/impact", requireAuth, requireOwnedRepository, async (request, response, next) => {
    try {
        const saved = await loadImpact(request.repository!.id, request.user!.id);
        response.json(saved ?? { payload: null, markdown: "" });
    } catch (error) {
        next(error);
    }
});

router.post("/impact/understand", requireAuth, requireOwnedRepository, async (request, response, next) => {
    try {
        const requirement = typeof request.body?.requirement === "string" ? request.body.requirement.trim() : "";
        if (requirement === "") {
            response.status(400).json({ error: "Type the requirement first." });
            return;
        }
        response.json(await understandRequirement(request.repository!.id, request.user!.id, requirement));
    } catch (error) {
        next(error);
    }
});

router.post("/impact/check", requireAuth, requireOwnedRepository, async (request, response, next) => {
    try {
        const requirement = typeof request.body?.requirement === "string" ? request.body.requirement.trim() : "";
        const startIds = Array.isArray(request.body?.startIds) ? request.body.startIds.filter((id: unknown) => typeof id === "string") : [];
        if (requirement === "" || startIds.length === 0) {
            response.status(400).json({ error: "Confirm at least one starting point." });
            return;
        }
        response.json(await checkImpact(request.repository!.id, request.user!.id, requirement, startIds));
    } catch (error) {
        next(error);
    }
});

router.post("/impact/export", requireAuth, requireOwnedRepository, async (request, response, next) => {
    try {
        const saved = await exportImpact(request.repository!.id, request.user!.id);
        response.json({ markdown: saved.markdown });
    } catch (error) {
        next(error);
    }
});

export default router;
