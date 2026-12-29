# CodeAtlas V1 — handoff extraction

Read-only snapshot of the repository as it exists for a merge decision. Facts below come from the source, the SQL migrations, and one test run on 2026-12-17. No live ZIP was analysed for this document, because that would write Neo4j and job rows.

Secrets: `backend/.env` and `frontend/.env.local` are not tracked by git (`git ls-files` shows only `backend/.env.example`). That example file commits a sample value for `NEO4J_PASSWORD` (`codeatlas123`). Treat it as a committed sample credential, not a production secret. No API keys are quoted here.

## 1. Overview

CodeAtlas accepts a JavaScript/TypeScript ZIP, parses it statically, stores a property graph, and serves three dashboard views. It does not execute the uploaded program.

| Feature | Status | Honest completion | Notes |
| --- | --- | --- | --- |
| Knowledge graph | Working | ~80% | Parse, Neo4j persist, D3 view, filters, search, details. JS/TS only. Quality depends on symbol resolution. |
| Analysis report | Partially working | ~70% | Deterministic digest plus Grok JSON. Fails closed if the model times out, returns empty text, or invalid JSON. |
| Function “core purpose” | Partially working | ~65% | Same LLM dependency. Cached in the API process only. |
| Coremation workflows | Partially working | ~40% | Pipeline runs and the UI renders. User-facing flows are often short, generic, or the wrong entry points (logout, contact). |
| Change-impact analysis | Not started | 0% | The About page states it is excluded. No chat-to-impact, sprint, or CSV/README export code. |
| Auth and ownership | Working | ~85% | Supabase email/password, JWT check, owner-scoped reads. Email confirmation and RLS are not fully proven by automated tests. |
| Plans and payments | Not started (display only) | ~15% | Free / Starter / Pro copy exists. Nothing is enforced. No payment provider. |
| Async upload and worker | Partially working | ~75% | Implemented. Requires Supabase, R2, Neo4j, and a long-lived worker. A worker `fetch failed` loop was observed when Supabase was unreachable. |

Overall product for a demo of “upload and see a graph”: usable. Overall product for “correct end-to-end user journeys”: not ready to merge as the source of truth.

## 2. Repo map

There is no root `package.json`. Two apps plus docs and SQL.

| Path | Role | Size measured this pass |
| --- | --- | --- |
| `frontend/` | React dashboard and public site. Vite dev server port 5173 proxies `/api` to port 5000. Deployed on Vercel (`frontend/vercel.json` SPA rewrites). | `frontend/src`: 57 files, about 8,800 lines |
| `backend/` | Express API (`src/server.ts`) and worker (`src/worker.ts`) from the same TypeScript tree. | `backend/src`: 129 files, about 14,900 lines |
| `backend/supabase/migrations/` | PostgreSQL schema for Supabase | 2 SQL files, about 260 lines |
| `backend/scripts/dev-all.js` | Spawns `npm run dev` and `npm run dev:worker` | launcher only |
| `docs/` | Build logs and this handoff | `docs`: 32 files, about 5,000 lines |
| `docker-compose.yml` | Neo4j 5 only | |
| `backend/src/test-fixtures/` | Small JS/TS graphs for Vitest | |
| `frontend/dist`, `backend/dist` | Build output. Do not treat as source. | |
| `REPOs/` | A local ZIP used as a manual sample. Not a saved analysis result. | |

Communication: the browser calls Supabase Auth directly and calls Express with the bearer token. Express reads PostgreSQL (via the Supabase secret key), R2, Neo4j, and the LLM. The worker polls PostgreSQL, downloads the ZIP from R2, and writes Neo4j. The API and the worker do not share memory. `rememberGraph` in the worker is invisible to the API, so a graph is only visible after a successful Neo4j write.

## 3. Tech stack

Languages: TypeScript (backend target via `typescript` 5.9.3; frontend `typescript` 5.6.3) and SQL.

Backend dependencies and why they exist:

- `express` 5.2.1, `cors` 2.8.6 — HTTP API
- `multer` 2.4.0 — multipart ZIP, 50 MB cap in `repository.routes.ts`
- `unzipper` 0.12.5 — extract
- `@babel/parser` 7.29.9, `@babel/traverse` 7.29.8 — AST
- `typescript` — compiler API in `symbol.resolver.ts` (also the build compiler)
- `neo4j-driver` 6.2.0
- `@supabase/supabase-js` 2.119.0
- `@aws-sdk/client-s3` 3.1171.0 — R2
- `dotenv` 18.0.5
- Dev: `vitest` 5.0.3, `supertest` 7.3.1, `ts-node-dev` 2.0.0

Frontend dependencies:

- `react` / `react-dom` 18.3.1
- `vite` 5.4.11, `@vitejs/plugin-react` 4.3.4
- `d3` 7.9.0 — force graph
- `tailwindcss` 3.4.17, `postcss`, `autoprefixer`
- `@supabase/supabase-js` 2.119.0
- Dev: `vitest` 2.1.9, Testing Library, `jsdom`

No Redis, no Bull, no tree-sitter, no Python parser, no Stripe.

External services:

- LLM: OpenAI-compatible `POST {LLM_API_BASE_URL}/chat/completions`. Defaults in `backend/src/config/env.ts`: base `https://api.x.ai/v1`, model `grok-4.7`, timeout 120000 ms if unset. `.env.example` still shows 60000 ms.
- Auth and SQL: Supabase (Auth + PostgreSQL).
- Objects: Cloudflare R2.
- Graph: Neo4j 5, Bolt 7687. Docker Compose or Neo4j Desktop.
- Hosting: frontend on Vercel. API and worker are not deployed in this repo.

Commands:

- Backend API: `npm run dev` (port 5000)
- Worker: `npm run dev:worker`
- Both: `npm run dev:all`
- Backend tests: `npm test`. Typecheck script exists: `npm run typecheck` (not run for this handoff).
- Frontend: `npm run dev`, `npm test`, `npm run build`
- Neo4j: `docker compose up -d neo4j` (fails if Docker Desktop is not running; a local Neo4j on 7687 is enough)

Backend env names: `NEO4J_URI`, `NEO4J_USERNAME`, `NEO4J_PASSWORD`, `NEO4J_DATABASE`, `PORT`, `LLM_API_KEY`, `LLM_API_BASE_URL`, `LLM_MODEL`, `LLM_API_TIMEOUT_MS`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `R2_ENDPOINT`, `WORKER_POLL_INTERVAL_MS`, `WORKER_STALE_SECONDS`, `UPLOADS_DIR`, `EXTRACTED_DIR`, `KEEP_EXTRACTED`.

Frontend env names: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_API_URL` (production API origin; empty in dev).

## 4. Architecture and data flow

1. `frontend/src/components/UploadPanel.tsx` sends the file.
2. `POST /api/repositories/analyze` → `analyzeRepositoryUpload` in `backend/src/controllers/repository.controller.ts`.
3. Auth middleware verifies the Supabase JWT. Ownership middleware is used on later reads.
4. The controller checks the ZIP, inserts `repositories`, uploads to R2 key `repositories/{userId}/{repositoryId}/source.zip`, inserts `analysis_jobs`, returns 202.
5. `backend/src/worker.ts` `processJob` calls `claimNextJob` (`jobs.service.ts` → SQL `claim_analysis_job`, `FOR UPDATE SKIP LOCKED`).
6. Stages written to the job: `downloading` (progress 10), `extracting` (25), `parsing` (50), `persisting_graph` (90), `completed` (100). Progress does not move during the long parse.
7. `extractZip` (`ingestion.service.ts`) then `analyzeAndStore` (`parser.service.ts`) → `analyzeRepository` (`analysis.service.ts`) → `saveGraph` (`graph.service.ts`).
8. The browser polls `GET /api/jobs/:jobId` (`JobStatusPanel.tsx`). On completion it loads `GET /api/graph`.
9. Report tab: `GET /api/analysis` → `generateRepositoryReport`.
10. Coremation tab: `GET /api/journeys` → `buildJourneys` then `presentJourneysBatch`.

Timing: no saved benchmark in the repo. A direct one-token Grok call in an earlier debug was about 2–18 seconds. A 30 MB ZIP that included dependencies was reported by the operator as about 15 minutes, dominated by extraction and `ts.createProgram`, not by R2. The TypeScript host now refuses `node_modules` except `typescript/lib`, and unzip skips ignored directories. That speed-up is unverified on a 30 MB archive in this pass.

Fragile points: worker has no heartbeat during parse (`WORKER_STALE_SECONDS` default 900, so a second worker can reclaim a long job); API and worker memory are separate; Neo4j down means `graphPersisted: false` and an empty graph for the API; journey listing blocks on the LLM before the first paint.

## 5. Data model

PostgreSQL (`0001_build06_auth_and_ownership.sql`, `0002_build07_async_analysis.sql`):

- `profiles`: `id` (auth.users), `full_name`, `avatar_url`, timestamps. Trigger `handle_new_user`.
- `repositories`: `id`, `user_id`, `name`, `source_type` default `zip`, `status` (`analyzing|completed|failed`), `graph_persisted`, `node_count`, `relationship_count`, `source_object_key`, timestamps.
- `analysis_jobs`: `id`, `repository_id`, `user_id`, `status` (`pending|processing|completed|failed`), `progress` 0–100, `stage`, `error_message`, `attempt_count`, `max_attempts` default 3, `locked_at`, `started_at`, `completed_at`.

RLS is on. The service-role key bypasses it. The backend must filter by user id itself. It does, in the service layer.

Neo4j: one label pattern `Entity` with property `repository` = repository UUID. Relationship types are only `CONTAINS`, `IMPORTS`, `CALLS`, `EXTENDS` (`graph.types.ts` `RelationshipType`). Node `type` property is `Repository | Directory | File | Class | Function | Method | Variable`. Important properties: `id`, `name`, `filePath`, `startLine`, `endLine`, `category`, `inDefaultScope`, `sourceSnippet`, `exported`, `async`. `CALLS` edges carry `occurrences` (line, branch, condition, awaited, sequence). File nodes carry `workflowEvidence` JSON (routes, requests, mounts, UI events, navigations, db operations, state, control-flow units). `schemaVersion: 2` means Build 08 evidence is present.

Workflow JSON (`workflow.types.ts`): steps with `kind` in `entry|function|route|terminal|error|boundary|ui_event|frontend_route|database|state|navigation`, plus `entityId`, `filePath`, `line`, `evidence` (`resolved|ambiguous|unresolved`).

Journey JSON (`journey.types.ts`): `stages[]` (`id`, `label`, `description`, `category`, `evidenceRefs`, `sourceReferences`), `edges[]`, `branches[]`, `pathSentence`, `completeness`, `confidence`, `rankingScore`, `workflowIds`. The UI type in `frontend/src/workflow.ts` mirrors this.

There is no shared versioned contract file between a future extractor and this UI. The frontend duplicates the interfaces by hand.

## 6. Code analysis pipeline

`findSourceFiles` (`repository.service.ts`) walks the tree and keeps `.ts`, `.tsx`, `.js`, `.jsx`. It skips directories in `ignore.utils.ts` (`node_modules`, `.git`, `dist`, `build`, `coverage`, `.next`, `out`, `vendor`, `.turbo`, `.cache`, `.parcel-cache`, `storybook-static`, `venv`, `.venv`, `__pycache__`, `bower_components`, `tmp`). It skips `*.min.js`, `*.bundle.js`, and files over 800 KB.

`parseFile` (`ast.parser.ts`) uses Babel. `.ts`/`.tsx` get the TypeScript plugin plus decorators-legacy, class properties, and private methods (so Nest-style files are not dropped). JSX plugin is added for `.jsx`/`.tsx`. A parse error is logged and the file is skipped (`analysis.service.ts`).

`extractEntities` creates File, Class, Function, Method nodes, including `const` arrow functions. `createSymbolResolver` builds one `ts.createProgram` with a host that does not open dependency `.d.ts` files. Calls that land in libraries are unresolved on purpose. `extractRelationships` emits CONTAINS, IMPORTS, CALLS, EXTENDS. EXTENDS is name-match. Unresolved calls are recorded, not guessed.

Per-file evidence extractors: `boundary.extractor.ts` (Express routes, mounts, fetch/axios), `ui-event.extractor.ts` (JSX handlers), `navigation.extractor.ts` (React Router, `navigate`, `createBrowserRouter`; template URLs like `` /orders/${id} `` become `/orders/:param` but are marked non-static), `database.extractor.ts` (Mongoose-style, conservative), `state.extractor.ts` (`useState`), `control-flow.extractor.ts`.

Languages not supported: Python, SQL, Java, Go, PHP, Ruby. Next.js file routes are recognised later by `route-table.ts` (`app/**/page.tsx`, `pages/**`), not by a separate parser.

Known failure modes: dynamic URLs stay unmatched; callback-as-reference (`router.post(path, handler)`) depends on the handler id resolving; decorators parse but are not modelled as routes; Prisma/SQL strings are not a first-class sink unless they look like a known DB call; the TypeScript program is still the slow stage on large repos.

## 7. Coremation / workflow extraction

This is the weak feature. Two layers, then an optional third.

**Deterministic extraction**

`buildWorkflows` (`workflow.service.ts`) does not call a model. It:

1. Collects Express route steps and HTTP links (`collectRouteSteps`, `collectHttpLinks`, `route-matching.ts`). A static client request is joined to a route with the same method and normalised path, including mounts (`app.use("/api", router)`).
2. Builds entry candidates: `api_route` (route handler), `exported_callable` (exported function with no inbound CALLS that itself calls something or issues HTTP), `ui_event` (JSX handler id), `frontend_route` (`route-def` with a `callerId`).
3. Sorts entries user-action first and applies budgets: ui 10, frontend route 8, api route 8, route 4, exported callable 4, hard cap 24 (`ENTRY_BUDGET`, `MAX_WORKFLOWS`).
4. Walks CALLS from the entry (`MAX_DEPTH` 10, `MAX_STEPS_PER_WORKFLOW` 24, `MAX_EDGES` 40, `MAX_PATHS` 8). Attaches database, state, and navigation steps that belong to a visited function. Single-step entries are dropped.
5. `validateWorkflow` drops steps whose `entityId` is not in the graph. `rankWorkflows` / `scoreWorkflow` (`ranking.service.ts`) adds points for UI, HTTP, database, and navigation, and subtracts points for logout/contact/theme when the path crosses fewer than three layers. The returned list is then sorted by **step count**, not by that score, and sliced to 24. Score is used again only when journeys are ordered.

`buildJourneys` (`journey.service.ts`):

1. Re-sorts workflows by `rankingScore`.
2. `buildRouteTable` maps a URL to a page entity (explicit `<Route>` first, then Next `page.tsx` / `pages` files). Dynamic segments (`:id`, `[id]`, `${id}`, numeric, UUID) share shape `*`.
3. `projectSteps` keeps non-utility, non-noise functions plus milestone kinds (ui, route, navigation, boundary, database), capped at 6 steps. Utilities matching `format|cn|clsx|...` are removed. That cap is why a real handler becomes two or three boxes.
4. Chains workflows only when a static `navigate()` target resolves to an entity owned by another workflow. A fallback merge joins workflows that share two entity ids.
5. Drops journeys with fewer than two stages and returns at most five. `journeyRank` again penalises logout/contact.

**LLM layer**

`listJourneys` always awaits `presentJourneysBatch` (`journey-presentation.service.ts`) before responding. The model receives only the already built journeys: id, title, category, label, description per stage. It does not receive the repository, file contents, or the graph. The system prompt asks for plain-language titles and one sentence per existing `stageId`, and forbids adding or removing ids. `validatePresentation` / the batch applier keep unknown ids out and clip length (title 90, summary 400, stage text 180). On any `LlmError` the deterministic text is returned. Structure (stage ids, edges) is not taken from the model. Titles and descriptions are.

Separate, on-demand endpoints: `POST /api/workflows/:id/refine` and `POST /api/workflows/:id/explain` (`refine.service.ts`) send up to 24 existing step keys and ask for labels only. The Coremation screen uses journeys, not these workflow endpoints, for the main map.

**UI**

`CoremationView.tsx` calls `fetchJourneys`. It lays out stages left to right (`layoutJourney` in `coreFlow.ts`), animates edges, and opens a card with the description, “Comes from” / “Goes to”, and “View code” (`GET /api/repositories/:id/source`). The right sidebar lists up to five titles and `pathSentence`.

**Why results are wrong**

- Entry selection prefers clicks. A logout button that only navigates becomes a top-level “workflow” if nothing longer survives the budgets.
- `projectSteps` deletes the middle of the call chain once six boxes are reached, and deletes it earlier when names look like helpers. The picture no longer matches the code path.
- HTTP stitch requires a static URL. Axios instances, template strings marked non-static, and React Query wrappers often stay disconnected, so the UI island never meets the route handler.
- Ranking penalises logout, but the final workflow slice is by length. A long helper chain can still occupy a slot that a short checkout never gets.
- The LLM is allowed to replace a specific title. It cannot invent steps, but it can make a thin path sound like a business journey. Observed in this test run: deterministic title `Creates an order` came back as `Place an order` (`journey.api.test.ts`).
- There is no check that a stage label’s words appear in the cited lines. Evidence refs exist; the sentence is not tied back to those lines before display.
- Object creation and teardown are not concepts. A `new Order` or a destructor is invisible unless it is a recognised DB call.

Concrete cases:

1. Operator screenshot (no file saved): sidebar showed Contact us, Log out, and Admin log out. The open map was two nodes, “User Logout” → “Opens the page”. Cause: UI entry plus `navigate` to `/` or an empty target, middle calls dropped, generic `navSentence`.
2. Fixture `backend/src/test-fixtures/boundaries`: `POST /orders` is a real route and `submitOrder` calls `fetch`. The journey test expects a multi-stage journey. That is the happy path the unit tests lock in. It is not evidence about a real shop.
3. This handoff’s test run: with `LLM_API_KEY` set, `GET /api/journeys` in `journey.api.test.ts` failed because the live model renamed the only journey. The test expected the deterministic title. So the “wording only” layer changes what the user reads, and the test suite is not isolated from the network.

No saved workflow JSON or token logs exist in the repo.

## 8. Change impact analysis

Not implemented. `frontend/src/site/pages/AboutPage.tsx` says change-impact analysis, runtime tracing, and code generation are out of scope. There is no chat box that accepts a requirement, no impact query, no sprint estimate, and no CSV or README export of impacted nodes.

## 9. Knowledge graph and report

Graph build: `analyzeRepository` → `buildGraph` (`parser/graph.builder.ts`) adds Repository and Directory nodes, dedupes, drops dangling edges. `annotateScope` (`scope.service.ts`) marks tests/config versus application files. `saveGraph` batches UNWIND writes and replaces that repository’s nodes.

Render: `frontend/src/components/GraphView.tsx` uses D3 7 force layout. Filters in `graphFilters.ts` and `FilterPanel.tsx`. Search in `search.ts` / `SearchPanel.tsx`. `DetailsPanel.tsx` lists neighbours from the loaded graph. `archRoles.ts` adds heuristic icons (database, auth, api). Those icons are guesses.

Node descriptions: `summarizeFunction` sends the node’s `sourceSnippet` plus caller and callee names. Prompt: one sentence, at most 25 words, snippet is data. Cache key is repository + model + prompt version `v2` + node id, in process memory only. A restart or a second API instance misses the cache. Empty or failed calls return `LlmError` to the client (502/503/504). There is no check that the sentence matches the snippet.

Report: `buildRepoDigest` (`repo-digest.ts`) counts nodes, relationships, fan-in/out, cycles, large files. `generateRepositoryReport` sends that JSON only (not source). Prompt asks for scores 0–10, factors, strengths, risks, recommendations, limitations, strict JSON. `normalizeReport` drops empty factors and clamps scores. Cache key includes a graph signature. Same failure mode as other LLM calls: the tab shows the error string. It does not fall back to a numbers-only report.

## 10. LLM usage

One client: `chatComplete` in `backend/src/services/analysis/llm.client.ts`. No SDK. Bearer token from `LLM_API_KEY`. Body: `model`, `messages`, `temperature` default 0.2, `max_tokens` default 1200. `reasoning_effort: "low"` is added when the base URL contains `groq.com` or `x.ai`, or the model contains `gpt-oss` or starts with `grok-`. That field was added because `grok-4.7` spent the budget on hidden reasoning and returned empty `content`. If `content` is empty, `reasoning_content` is used.

Call sites:

| Function | File | Purpose | maxTokens passed |
| --- | --- | --- | --- |
| `generateReport` | `report.service.ts` | Scalability report JSON | 1800 |
| `summarizeFunction` | `function-summary.service.ts` | One sentence | default 1200 |
| `presentJourney` | `journey-presentation.service.ts` | One journey’s wording | 900 |
| `presentJourneysBatch` | same | All listed journeys | 1600 |
| refine / explain | `refine.service.ts` | Workflow labels or explanation | see file (bounded) |

Timeout: `LLM_API_TIMEOUT_MS` (code default 120000). No retry loop. 401/403 → 502, 429 → 503, timeout → 504, empty body → 502, network → 502. Journey presentation catches `LlmError` and falls back. The report and function summary do not.

Validation: journey and refine paths reject unknown ids. They do not open the cited file and check the sentence. Report validation checks JSON shape, not that numbers match the digest (the model can still misstate a number that was in the prompt).

Cost: the client does not read the provider `usage` object. Cost per analysis is not measurable in this codebase.

The earlier “API error before evaluation” symptom matches this client: a reasoning model with a 60 s timeout, or empty `content`, surfaced as an analysis-tab error. Low reasoning effort and the `reasoning_content` fallback are in the current source. They are not proven against a full report on a real repository in this pass.

## 11. Frontend

No react-router. `frontend/src/router.tsx` is a tiny History API table. `SiteRouter.tsx` renders:

- `/` Home, `/features`, `/pricing`, `/docs`, `/about` inside `SiteLayout.tsx`
- `/choose-plan` plan screen or login
- `/app` `AuthGate` then `App.tsx`

`App.tsx` tabs, local state only: Knowledge Graph (`GraphView`), Analysis Report (`AnalysisReportView`), Coremation (`CoremationView`). No Redux, no React Query. Server data is `useState` plus a few module-level maps in `api.ts` (`summaryCache`, `journeyCache`). Those maps survive tab switches and go stale until a full reload.

Styling: Tailwind (`tailwind.config.js`) plus classes in `index.css` (`btn-liquid`, `glass-panel`). No design-token package. Indigo on near-black is hard-coded in components.

Reusable pieces if extracted carefully: `GraphView` plus `graphFilters.ts` / `graphLayout.ts` (they assume the CodeAtlas node shape), `CoremationView` plus `layoutJourney` (they assume `Journey`). Both import `api.ts` for data, so they are not standalone today.

What makes the UI hard to change: one `App.tsx` owns repository selection, job polling, and tab state; journey and workflow types are copied from the backend; the graph view persists zoom in a ref that several tests exist to protect (a past bug reset zoom after about 3 seconds).

## 12. Backend and API

All routes are mounted at `/api` except the error handler. `GET /api/health` is public.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | no | Process up |
| GET | `/auth/me` | yes | Current user |
| GET | `/repositories` | yes | Caller’s repositories |
| POST | `/repositories/analyze` | yes | Upload ZIP, enqueue |
| GET | `/graph` | yes + owner | Graph for `?repository=` |
| GET | `/jobs` | yes | Caller’s jobs |
| GET | `/jobs/:jobId` | yes | One job |
| POST | `/jobs/:jobId/retry` | yes | Re-queue |
| GET | `/analysis` | yes + owner | Report |
| GET | `/analysis/function` | yes + owner | Function sentence (`nodeId`) |
| GET | `/workflows` | yes + owner | Raw workflows |
| GET | `/workflows/:workflowId` | yes + owner | One workflow |
| POST | `/workflows/:workflowId/refine` | yes + owner | LLM labels |
| POST | `/workflows/:workflowId/explain` | yes + owner | LLM explanation |
| GET | `/journeys` | yes | Journeys (`repositoryId`) |
| GET | `/journeys/:journeyId` | yes | One journey, no LLM |
| POST | `/journeys/:journeyId/explain` | yes | LLM wording for one journey |
| GET | `/repositories/:repositoryId/source` | yes | File slice from the ZIP |

Middleware: `auth.middleware.ts` (`requireAuth`), `ownership.middleware.ts` (`requireOwnedRepository`). Journey routes check ownership inside the controller instead of the shared middleware. That is easy to get wrong on a new route.

Upload: Multer disk storage, 50 MB. Magic-byte check is in the controller (documented in build logs; not re-quoted here). `extractZip` skips entries outside the destination (`isPathInside` in `file.utils.ts`) and skips ignored directory names. Symlinks are not specially rejected. After the job, `processJob` deletes the local ZIP and the extraction directory unless `KEEP_EXTRACTED=true`. The R2 object is kept.

Worker: poll `WORKER_POLL_INTERVAL_MS` (default 1000) only when the queue is empty. `max_attempts` 3. Permanent errors (bad archive, no supported files) call `exhaustJob`. Other failures set status `failed` and can be retried. No request body size limit is set on `express.json()` beyond Express defaults. CORS is `app.use(cors())` with no origin allow-list.

## 13. Auth, plans, payments

Supabase Auth, email and password, in `frontend/src/auth/AuthContext.tsx` and `AuthScreen.tsx`. Session persists in the browser. Password reset uses the recovery URL. There are no roles and no admin flag in the schema.

Plans in `frontend/src/site/plans.ts`: `free`, `starter`, `pro`. The file’s own comment says they are not enforced. `requiresPayment` is true for Starter and Pro. Choosing a paid plan writes a pending flag in local storage (`PLAN_STORAGE_KEY`). No Stripe, no webhook, no entitlement table. Limits such as “3 repositories/month” and “10 MB” are marketing copy. The API still allows a 50 MB upload for every user.

## 14. Tests and quality

Run on 2026-12-17 with the developer’s existing env loaded (the journey test therefore called the real LLM):

- Backend: `npm test`. 27 files. 196 passed, 1 failed, 1 skipped. Failure: `src/__tests__/journey.api.test.ts` “lists journeys for the owner” expected title `Creates an order`, received `Place an order`.
- Frontend: `npm test`. 19 files, 129 passed.
- `npm run typecheck` was not run.
- No ESLint script in either `package.json`.
- No coverage script. Gaps: no end-to-end test with R2 and Neo4j together (Supabase integration test exists and can skip), no test that a real shop produces a checkout journey, no test that the report survives an empty Grok body.
- `TODO` / `FIXME` / `HACK` search on `*.ts`, `*.tsx`, `*.js`, `*.sql`, `*.md` returned no matches.

## 15. Real-run evidence

No analysis output, token log, or workflow JSON is stored in the repository. `REPOs/` contains a ZIP named as a manual MERN sample. It was not analysed here, because a run would write Neo4j and possibly R2.

Qualitative evidence from the operator, not from a file:

- A logout-heavy UI produced three sidebar items (Contact us, Log out, Admin log out) and a two-node map. That is the current Coremation failure mode.
- A worker loop printed `Could not claim an analysis job: TypeError: fetch failed` when Supabase could not be reached. Uploads then never start.
- Docker Compose for Neo4j fails when Docker Desktop is not running. A Neo4j already bound to 7687 is sufficient.
- Grok connectivity with the configured key was confirmed earlier by a one-word completion. That does not prove report JSON quality.

This pass did not run a sample repository.

## 16. Known bugs, limitations, debt

Ranked by effect on what the user sees:

1. Journey quality. Entry budgets, the six-step cap, and static-only HTTP matching drop or shorten the flows people came to see. Root cause: `workflow.service.ts` and `projectSteps` in `journey.service.ts`.
2. LLM wording is on the critical path of `GET /api/journeys` and is not hermetic. Root cause: `presentJourneysBatch` plus a real key in the environment used by tests. The failing test is the proof.
3. Report and function summary fail closed on LLM errors. Root cause: `analysis.controller.ts` maps `LlmError` to an HTTP error and has no deterministic report.
4. Parse time and stale jobs. One progress tick at 50% for the whole parse; stale reclaim at 900 seconds. Root cause: `worker.ts` and `claim_analysis_job`.
5. API cannot see a graph the worker only held in memory. Root cause: `graph.store.ts` is per process; Neo4j is mandatory for the async path.
6. Plans do not gate anything, while the UI says they do. Root cause: `plans.ts` is display-only; upload limit is hard-coded at 50 MB.
7. Language coverage is JS/TS only. Root cause: `findSourceFiles` extension list and Babel-only parse.
8. CORS is open and `express.json` has no explicit limit. Lower impact on output quality, real for a public API.
9. Caches (reports, summaries, journey wording) are in-memory. A restart or a second instance recomputes and can double-call the model.
10. `.env.example` contains a sample Neo4j password. Easy to confuse with a real secret.

## 17. Extension points

(a) New Express/React entry detector. Plug in beside `collectRouteSteps` and the UI-event loop in `buildWorkflows` (`workflow.service.ts`) and `navigation.extractor.ts`. Difficulty: medium. Conflict: entry budgets and the “exported callable” heuristic will still crowd the new entries unless the sort is changed.

(b) Client-to-server HTTP linker. `boundary.extractor.ts` plus `route-matching.ts` already do the static case. Extend them for Axios instances and template URLs that are currently `targetStatic: false`. Difficulty: medium. Conflict: non-static URLs are intentionally not guessed; a fuzzy matcher will create false links the UI will draw as fact.

(c) Validator that rejects an LLM step whose citation does not exist. Journey validation already drops unknown entity ids (`journey-validation.ts`) before the model runs. A citation check belongs after `presentJourneysBatch`, comparing stage text to `sourceReferences`, or inside `validatePresentation`. Difficulty: low for id checks (done), medium for “the sentence must be supported by those lines”. Conflict: the model is allowed to paraphrase, so a literal substring check will reject good wording.

(d) Shared JSON contract with file, line range, symbol, and explicit gaps. Types already carry `evidenceRefs` and `sourceReferences` (`journey.types.ts`) but the frontend re-declares them (`frontend/src/workflow.ts`) and gaps are only `completeness: partial` plus unresolved step evidence. Difficulty: medium. Conflict: any renamed field breaks `CoremationView` and the tests together.

(e) Gold-file scorer. No harness. Add a fixture directory and a test that runs `buildJourneys` with the LLM forced off and compares stage entity ids. Difficulty: low to medium. Conflict: `journey.api.test.ts` currently calls the live model, so a scorer must not go through `listJourneys`.

(f) Safer ZIP. `isPathInside` and ignored-directory skips exist. Missing: symlink rejection, a cap on uncompressed size and file count, and a per-entry size cap. Difficulty: low. Conflict: none with the graph; `extractZip` is the only place to change.

(g) New swimlane viewer. Replace or sit beside `CoremationView.tsx` and `layoutJourney`. The component assumes a single left-to-right chain and one card. Difficulty: medium. Conflict: playback state, Fit/Replay, and the test ids in `CoremationView.test.tsx`.

(h) Python parsing. No hook. A new extractor would have to emit the same `GraphNode` / `workflowEvidence` shapes before `buildWorkflows` will see it. Difficulty: high. Conflict: Babel and the TypeScript program are the only parsers; `findSourceFiles` will ignore `.py` until the extension list changes. Build 10’s note in `docs/build-logs/build-10-language-reach-and-worker-host.md` is a plan, not code.

## 18. Portability and keep/rewrite

| Module | Verdict | Reason |
| --- | --- | --- |
| Auth, ownership, jobs SQL | Keep-with-fixes | Works; service-role bypass means every new query must filter by user id. |
| Upload, R2, worker shell | Keep-with-fixes | Right split for a long parse. Add heartbeat, uncompressed-size cap, symlink policy. |
| Babel entity and relationship extraction | Keep-with-fixes | Good enough for JS/TS graphs. Slow TypeScript program and unresolved dynamic calls remain. |
| Neo4j graph service | Keep-as-is | Batched writes and repository scoping are the right store for this graph. |
| Workflow and journey engine | Rewrite | The budgets, length sort, and six-step projection are why flows look wrong. Keep the evidence extractors; replace selection and projection. |
| LLM client | Keep-with-fixes | Small and clear. Stop putting it on the journey GET path; record `usage`; do not let tests hit the network. |
| Report and function summary | Keep-with-fixes | Useful once the graph exists. Add a non-LLM fallback so the tab is never blank. |
| Coremation React view | Keep-with-fixes | The map and sidebar are reusable if the JSON contract stays. Do not keep the assumption that two nodes are a workflow. |
| Public site and plans | Keep-as-is for copy, Discard as enforcement | Display only. Do not merge it as if billing exists. |
| Change impact | Discard (nothing to merge) | Not in this codebase. |
| In-memory graph store | Discard for production reads | Hides “Neo4j failed” inside the worker and cannot feed the API. |

Five changes that would move workflow accuracy the most:

1. Select the five journeys by cross-layer score (UI → HTTP → database), not by step count, and do not let logout or contact fill the list when a longer API path exists.
2. Stop truncating a traced path to six boxes; collapse helpers into the parent step’s metadata instead of deleting the route and the save.
3. Finish static HTTP matching for Axios and for template URLs that `navigation.extractor.ts` already rewrites to `:param`, and mark anything still dynamic as an explicit gap.
4. Return deterministic journeys from `GET /api/journeys` immediately. Run Grok only on an explicit “reword” action, and never in tests.
5. Add a gold fixture (a small Express + React shop) scored on entity ids and route paths with the model disabled, and fail CI when the checkout path disappears.
