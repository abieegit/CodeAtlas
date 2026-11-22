import { Router } from "express";

import { getSourceFile } from "../controllers/source.controller";
import { requireAuth } from "../middleware/auth.middleware";

const router = Router();

/* Build 08 — secure, ownership-checked source retrieval. */
router.get(
    "/repositories/:repositoryId/source",
    requireAuth,
    getSourceFile
);

export default router;
