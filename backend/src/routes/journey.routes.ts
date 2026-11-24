import { Router } from "express";

import { getJourney, listJourneys, postJourneyExplanation } from "../controllers/journey.controller";
import { requireAuth } from "../middleware/auth.middleware";

const router = Router();

/* Build 8.2 — business journeys. Additive: existing routes unchanged. */
router.get("/journeys", requireAuth, listJourneys);
router.get("/journeys/:journeyId", requireAuth, getJourney);
router.post("/journeys/:journeyId/explain", requireAuth, postJourneyExplanation);

export default router;
