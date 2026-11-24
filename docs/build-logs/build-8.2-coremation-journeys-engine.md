# Build Log — Build 8.2 — Coremation business journeys

| Field | Value |
| --- | --- |
| Unique file name | `build-8.2-coremation-journeys-engine.md` |
| Build | 8.2 |
| Status | **Open** (closes when Build 8.3 begins) |
| Date | 2026-11-18 |
| Scope | Journey intelligence engine, evidence validation, validated Groq presentation, interactive concept-map UI |
| Result | Backend **26 files / 185 tests** passing + build clean; frontend **17 files / 126 tests** passing + build clean |

## Objective
Turn per-entry workflows into complete, evidence-backed business journeys with stages, branches,
outcomes, clickable explanation cards and a full-size animated concept map — never inventing a
relationship.

## What was implemented

### 1. Journey Intelligence Engine
New `backend/src/services/workflow/journey.types.ts` (Journey / JourneyStage / JourneyEdge /
JourneyBranch / evidence + completeness) and `journey.service.ts` (`buildJourneys`):
- Reuses `buildWorkflows` (per-entry reconstruction) as the evidence source.
- Groups ordered workflow steps into business **stages** by category
  (`user_action | processing | backend | data | decision | outcome`) — decisions come from real
  branch conditions, data stages from real DB steps.
- Builds stage **edges** (call/http/navigation/data/branch) and **branches** from workflow paths,
  with a plain label ("If it fails" / "If <condition>").
- Merges separate workflows into one journey **only when they share ≥2 real graph entities**
  (identical code entities); merged journeys are marked `partial`.
- Every stage carries `evidenceRefs` + `sourceReferences` (file, start/end line).
- `completeness` is `partial` when truncated or any step is unresolved/ambiguous.

### 2. Evidence validation
New `backend/src/services/workflow/journey-validation.ts` (`validateJourney`): drops stages whose
entity is not in the graph or that have no evidence/source, drops edges referencing dropped stages,
filters branch paths, and marks the journey `partial`. A journey with no surviving stage is not
returned.

### 3. Groq semantic synthesis (optional, non-structural)
New `backend/src/services/workflow/journey-presentation.service.ts` (`presentJourney`,
`validatePresentation`, `deterministicPresentation`) using the existing `analysis/llm.client.ts`:
- Only describes existing stages; every returned `stageId` is validated against the journey.
- Unknown ids are dropped and counted; structure/order is never taken from the model.
- Missing key / timeout / invalid JSON → deterministic fallback (`state: "unavailable" | "rejected"`).

### 4. API (additive)
- `GET /api/journeys?repositoryId=<id>` — owner's journeys.
- `GET /api/journeys/:journeyId?repositoryId=<id>` — one journey.
- `POST /api/journeys/:journeyId/explain?repositoryId=<id>` — validated presentation / fallback.
- Existing `/api/workflows*` unchanged. Ownership enforced via `findRepositoryForUser`.

### 5. Interactive concept map (frontend)
`components/CoremationView.tsx` rewritten to render **journeys**; new journey types in
`workflow.ts`; `api.ts` adds `fetchJourneys`/`fetchJourney`; `coreFlow.ts` adds `layoutJourney`
(layered, branch-aware) + `categoryLabel`. The map:
- Fills the workspace (`viewBox` + `preserveAspectRatio`, responsive), with **drag-to-pan** and
  **scroll-to-zoom** and a **Fit** control.
- Large stage cards with a plain label, one-line description, category tag and source ref.
- Animated directional edges + an auto-play sweep along the journey, with one **Replay** action.
- Clicking a stage opens an **explanation card** (role, Before/After, evidence, **View code** →
  secure source endpoint) that closes back to the map.
- Right column lists the discovered journeys (title · stage count · partial). Honest empty/loading/
  error states; no technical badges by default.

## Files
- **New backend:** `services/workflow/journey.types.ts`, `journey.service.ts`,
  `journey-validation.ts`, `journey-presentation.service.ts`; `controllers/journey.controller.ts`;
  `routes/journey.routes.ts`; tests `journey.service`, `journey.api`, `journey.presentation`.
- **Modified backend:** `server.ts` (register journey routes).
- **Modified frontend:** `workflow.ts` (journey types), `api.ts` (journeys), `coreFlow.ts`
  (`layoutJourney`, `categoryLabel`), `components/CoremationView.tsx` (concept map),
  `components/CoremationView.test.tsx`, `App.test.tsx`.
- **Docs:** this log, `docs/build-logs/README.md`, root `README.md`.
- **No DB migration, no Neo4j schema/relationship change, no new dependency.**

## Verification (actual)
- Backend `npx tsc --noEmit` clean; `npm test` **26 files / 185 tests passing**; `npm run build` clean.
- Frontend `npx tsc -p tsconfig.json --noEmit` clean; `npm test` **17 files / 126 tests passing**;
  `npm run build` clean.
- Existing auth/ownership/R2/Neo4j/workflow suites unchanged and green.

## Honest limitations
- **Journey merging is conservative** (shared ≥2 entities). Navigation→page linking is limited
  because `<Route element>` components are not yet resolved to entities, so multi-page chains are
  shown where entity evidence connects them, otherwise as a single `partial` journey. Nothing is
  fabricated.
- Stages are grouped heuristically from step categories; complex branches may still need layout
  tuning (edges can cross on very wide graphs).
- Groq presentation is validated + fallback but **not live-verified** in this run (mocked/failed-safe).
- The stage explanation card shows deterministic descriptions; the Groq explain endpoint exists and
  is tested for validation/fallback.
- Still a static reconstruction — the UI states it is not a live recording.

## Manual check
Upload + re-analyse a React/Express/Mongoose repo, open Coremation: the right column lists journeys,
the centre shows a full-size concept map with stage cards and branches, stages animate, clicking a
stage opens the explanation card with Before/After and View code.

## Out of scope
Change Impact Analysis, runtime tracing, new AI agents, model training, new DB/graph engine,
payments/subscriptions.
