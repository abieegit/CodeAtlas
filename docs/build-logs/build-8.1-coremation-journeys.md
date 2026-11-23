# Build Log — Build 8.1 — Coremation business-journey explorer

| Field | Value |
| --- | --- |
| Unique file name | `build-8.1-coremation-journeys.md` |
| Build | 8.1 |
| Status | **Open** (closes when Build 8.2 begins) |
| Date | 2026-11-18 |
| Scope | Coremation UX only: business-journey list, plain-language presentation, 3-column layout, journey animation, no technical metadata |
| Result | Frontend **17 files / 126 tests** passing; frontend production build clean. Backend unchanged and green (**23 files / 169 tests**). |

## Objective
Turn Coremation from a technical call-path viewer into a business-journey explorer: a developer
picks one of the app's real journeys, watches it animate, and understands — in plain words — what
the user does, what the app does, the decisions, and the outcomes.

## What changed (frontend only)
- **New `frontend/src/coreFlow.ts`** — deterministic plain-language + journey logic:
  `humanizeName` (`submitHandler` → "Submit", `calcPrices` → "Calculate Prices"),
  `stepSentence` (routes → "Creates an order", DB → "Saves the Order", navigation → "Opens
  receipt"), `summaryTitle`, `groupJourneys` (top 5 business journeys, technical paths separated),
  `pathLabel` ("If it fails" / "If <condition>"), `journeyHeadline`, and one honesty note.
- **`components/CoremationView.tsx` rewritten** — three columns: app sidebar · selected journey ·
  **journeys list on the right**. The permanent Step Detail panel and all technical metadata
  (ENTRY/CALL/DB/STATE badges, entry types, confidence, evidence, provenance, limits) are gone.
  Steps are plain sentences; branch/condition steps show "If …"; a selected step shows one compact
  line + `View code` (secure source endpoint). Animation auto-plays on select with a single
  **Replay journey** action (no Play/Pause/Prev/Next/Speed/Reset toolbar). Technical call paths sit
  under a collapsed **"More technical paths"** section. Keyboard + reduced-motion preserved;
  the animation never calls the backend.
- **Tests updated** — `coreFlow.test.ts` (new) and `CoremationView.test.tsx` rewritten for the new
  UX; `App.test.tsx` Coremation assertions updated to the new plain title + honesty note.

## Files
- New: `frontend/src/coreFlow.ts`, `frontend/src/coreFlow.test.ts`.
- Modified: `frontend/src/components/CoremationView.tsx`, `frontend/src/components/CoremationView.test.tsx`, `frontend/src/App.test.tsx`.
- Docs: this log, `docs/build-logs/README.md`, root `README.md`.
- **Backend: no changes.**

## Verification (actual)
- `cd frontend && npx tsc -p tsconfig.json --noEmit` — clean.
- `cd frontend && npm test` — **17 files / 126 tests passing**.
- `cd frontend && npm run build` — clean.
- `cd backend && npm test` — **23 files / 169 tests passing** (unchanged).

## Honest limitations
- Plain labels are a deterministic heuristic over identifiers/evidence — readable, but not a
  semantic AI rewrite.
- Journeys are the strongest per-entry flows that the code links; a multi-page chain
  (login→dashboard→checkout→receipt) appears only where navigation/HTTP evidence connects it.
  Coremation never invents a flow.
- Branch/outcome styling is improved but still the SVG layered layout (no new visualization
  library); highly branching graphs may need more work in a later build.
- The AI "Explain / Improve labels" buttons were removed from the visible toolbar (endpoints
  remain); re-surfacing them is optional.

## Manual check
Upload a React + Express + Mongoose repo, re-analyse, open Coremation: the right panel lists plain
journeys ("Creates an order", …), the centre animates the selected journey, a step shows a plain
sentence + View code, and no technical badges appear by default.

## Out of scope
Change Impact Analysis (Build 8.2), runtime tracing, new libraries, backend rewrite.
