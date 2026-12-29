# Build Log — Build 08 — coremation-workflow-intelligence

| Field | Value |
| --- | --- |
| Unique file name | `build-08-coremation-workflow-intelligence.md` |
| Build number | 08 |
| Build name | coremation-workflow-intelligence |
| Status | **Closed** (Build 8.4 closed the Build 8 series) |
| Date opened | 2026-11-18 |
| Author | Muhammad Abdullah (47618) |
| Scope | Extend Coremation into evidence-backed workflow intelligence: UI events, navigation, database and state evidence, entry-point classification, improved correlation, evidence validation, deterministic ranking/confidence, secure source navigation and validated AI explanation |
| Regression baseline | Backend 20 files / 152 tests, frontend 15 files / 128 tests — all green before the first edit |
| Result | Backend **23 files / 169 tests**, frontend **16 files / 130 tests** — all passing; typecheck + production builds clean |

---

## 1. Objective

Make Coremation reconstruct **meaningful business workflows** (UI action → handler → API →
route/controller/service → database/state → outcome) from static evidence, while never claiming
runtime execution and never fabricating steps.

## 2. Phases implemented

**Phase 1 — Evidence foundation (done).** New extractors in `backend/src/parser/`:
`ui-event.extractor.ts` (supported JSX handlers), `navigation.extractor.ts` (React Router
`<Route>/<Link>`, `navigate()`, `history.push`, `createBrowserRouter`), `database.extractor.ts`
(Mongoose/MongoDB calls — **conservative**: capitalised/model-bound receivers or `this`, so
`arr.find()` is never a DB op), `state.extractor.ts` (`useState` init/write/read). Wired in
`analysis.service.ts`; `schemaVersion: 2` is written **only when new evidence exists**.

**Phase 3 — Cross-layer correlation (done).** `boundary.extractor.ts` now records
`axios.create({ baseURL })` instances and prefixes their static requests; dynamic/env URLs stay
wildcards. Existing segment matching, mounts and ambiguity/unresolved handling are unchanged.

**Phases 2/4/5 — Entry points + reconstruction (done).** `workflow.service.ts` now recognises
`ui_event`, `frontend_route`, `api_route` and `exported_callable` entries; attaches database,
state and navigation steps at their owning entity (with `db`/`state`/`navigation` edges); adds a
return/completion path from source `returns` evidence; dedupes equivalent workflows; and marks
truncation explicitly. The legacy size ordering is kept for API compatibility.

**Phase 6 — Ranking / validation (done).** New `ranking.service.ts`: deterministic
`scoreWorkflow`, evidence-derived `confidenceOf`, and `validateWorkflow` (drops any step whose
entity is absent from the graph, plus dangling edges/paths). Scores/confidence are attached to
every workflow and summary; the UI ranks for discovery.

**Phase 7 — Frontend + secure source (done).** `GET /api/repositories/:id/source` — authenticated,
ownership-checked, reads the ZIP from private R2, and **only serves paths that are File nodes in
that repository's stored graph** (path-traversal + arbitrary-entry defence), with a 512 KB cap
and a 400-line range. Frontend: ranked discovery with **Show more**, entry-type/confidence/DB
badges, a truncation warning, an **Open source** panel and source reading in the details view.

**Phase 8 — AI explanation (done).** New `explainWorkflow` + `validateExplanation` in
`refine.service.ts` and `POST /api/workflows/:id/explain`. The model may only explain existing
step keys; unknown keys are dropped and counted, structure is never mutated, and any failure
(no key/timeout/bad JSON) returns a deterministic explanation.

## 3. Files created / modified

**New (backend):** `parser/ui-event.extractor.ts`, `navigation.extractor.ts`,
`database.extractor.ts`, `state.extractor.ts`; `services/workflow/ranking.service.ts`;
`controllers/source.controller.ts`; `routes/source.routes.ts`;
`__tests__/evidence.extractors.test.ts`, `source.api.test.ts`, `explain.test.ts`.
**New (frontend):** `coremation.build08.test.ts`.
**Modified (backend):** `models/graph.types.ts` (evidence v2), `services/graph.service.ts`
(parse/fallback), `services/analysis.service.ts` (wiring), `parser/boundary.extractor.ts`
(axios baseURL), `services/workflow/workflow.service.ts` (entries, DB/state steps, return path,
dedupe, validation, ranking metadata), `services/workflow/workflow.types.ts`,
`services/workflow/refine.service.ts` (explanation), `controllers/workflow.controller.ts`,
`routes/workflow.routes.ts`, `server.ts`.
**Modified (frontend):** `workflow.ts` (types), `coremation.ts` (badges), `api.ts` (fetchSource,
explainWorkflow), `components/CoremationView.tsx` (discovery, badges, source panel, explanation).
**Docs:** this log, `docs/graph-model.md`, `docs/build-logs/README.md`, root `README.md`.

## 4. Schema / API changes (additive)

- `FileWorkflowEvidence` gains optional `uiEvents`, `navigations`, `dbOperations`,
  `stateOperations`, `schemaVersion` (JSON on Neo4j File nodes — **no DB migration**, no new
  relationship types). `evidenceVersion` is `"v2" | "v1" | "none"`.
- Workflow/Summary gain `entryType`, `rankingScore`, `confidence`, `complete`, `truncation`,
  `hasDatabaseOperation`, `truncated`; step kinds gain `ui_event`, `frontend_route`, `database`,
  `state`, `navigation`; edge kinds gain `db`, `state`, `navigation`. Existing fields unchanged.
- New endpoints: `GET /api/repositories/:id/source`, `POST /api/workflows/:id/explain`.
- `GET/POST /api/workflows*` routes unchanged.
- **Note:** the SQL migrations were relocated during this build to
  `backend/supabase/migrations/` (from the old root `supabase/migrations/`); apply them from there.

## 5. Tests executed and actual results

Commands (actual scripts): backend `npx tsc --noEmit`, `npm test`, `npm run build`; frontend
`npx tsc -p tsconfig.json --noEmit`, `npm test`, `npm run build`.

| Suite | Before Build 08 | After Build 08 |
| --- | --- | --- |
| Backend | 20 files / 152 tests | **23 files / 169 tests** — all passing |
| Frontend | 15 files / 128 tests | **16 files / 130 tests** — all passing |

- New backend tests: evidence extractors (8), source security (6), explanation validation (3).
- Existing suites (workflow reconstruction, Coremation, auth/ownership/jobs, Knowledge Graph) all
  pass unchanged — no test deleted or weakened.
- Source happy-path reads from a **real R2 archive** and live RLS are **not** automated (mocked /
  manual); see limitations.

## 6. Known limitations

- **DB detection is conservative** — `doc.save()` on a lowercase variable is not classified
  (only models/known bindings/`this`), trading recall for precision.
- **State evidence is local only** — no interprocedural data-flow; reads are recorded but only
  init/writes become steps.
- **Explanation endpoint is validated but not live-verified** with a real provider in this build.
- **Source happy-path** (real ZIP from R2) is verified by code + guards, not an automated test.
- Legacy graphs (`v1`/`none`) still reconstruct from Build-05 evidence only; v2 features require
  re-analysis.
- Workflow API ordering keeps the legacy size sort; the frontend ranks by `rankingScore`.

## 7. Manual verification

1. Re-analyse a MERN/TSX repo with `onClick`/`onSubmit`, `fetch`/axios, an Express route and a
   mongoose `create/find`, plus `useState`.
2. Open Coremation: expect `ui_event`/`api_route` entries, `DB`/`STATE`/`NAV` badges, a truncated
   warning where budgets apply, and confidence labels.
3. Select a step → **Open source** shows the real lines (ownership-checked).
4. **Explain (AI)** returns a summary or a deterministic fallback; structure never changes.

## 8. Git

Committed on `main` and pushed to `origin` (see `git log` for the Build 08 commit). No
credentials/secrets committed.

---

**Previous:** [`./build-07-upload-and-async-analysis.md`](./build-07-upload-and-async-analysis.md).
**Master overview:** [`./README.md`](./README.md).
