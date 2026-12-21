# Build v2.0: Coremation rebuild inside CodeAtlas V1 (brief for the coding agent)

Work ONLY inside the existing CodeAtlas V1 repository. Read AGENTS.md / existing rules and docs first, and follow the existing build-log convention in `docs/build-logs/` (file: `build-v2.0-flow-rebuild.md`, copy the structure of the latest existing log). Git tag at the end: `build-v2.0`.

## Goal
Make the Coremation tab produce correct, meaningful, evidence-backed user workflows, shown in a clear, light, readable UI, without breaking the Knowledge Graph, Analysis Report, auth, upload or worker. One engine only: the new flow engine REPLACES the old workflow/journey engine (no switches, no two engines side by side). The old code stays recoverable through the git tag `v1-baseline`.

## Architecture decision (fixed, do not revisit)
- ONE pipeline for all features: ZIP -> Babel entity extraction + TypeScript symbol resolver -> evidence extractors -> Neo4j graph (unchanged) -> NEW flow engine reads graph + evidence -> flows stored in Postgres -> UI.
- The Babel/AST graph stays exactly as it is for the Knowledge Graph. Coremation, the report and (later) change impact all read the same graph. No second parser, no second store, no per-feature architecture.
- The LLM is optional wording only. It never runs on a GET request, never adds or removes steps, never blocks results.
- Python is IN scope (Step 9), but only after the JS/TS gate (Step 5) and the UI (Step 8), with its own mini-gate, so it can never block the JS/TS result. No change-impact, no payments, no plan enforcement in this build.

## What to keep from the V2 experiment (reference only; the V2 folder is read-only reference: copy ideas and small pure files with tests, never its analyzer, tracer or viewer shell)
- Gold file + scorer idea (`scoreGold`), URL folding / route matching logic, safe-ZIP rules, gaps instead of guesses, evidence on every step, lane model, light theme tokens, step playback idea.

## Hard rules
1. Every step has evidence: file, start line, end line, symbol. Anything without evidence is dropped and counted in stats, never shown.
2. What cannot be proven becomes a visible gap with a reason ("URL built at runtime", "handler not resolved"). Never guess a link.
3. Flows are computed once, by the worker, at the end of the analysis job, and stored. `GET` endpoints read stored results. No LLM, no recomputation, no Neo4j heavy query on the hot path.
4. Deterministic: same repo, same output, byte for byte (stable sorting, stable ids = hash of entry entity id + route).
5. Never truncate silently. If a limit is hit, add an explicit gap "path continues (limit reached)".
6. Uploaded code is never executed. Secrets are never logged or sent to the LLM (`.env*` already skipped; keep it so).
7. Tests never call the network. `LLM_DISABLED=true` is forced in test setup.
8. Scope guard: anything not listed goes to `docs/IDEAS.md`. Keep each step's diff small, run tests after each step, update the build log after each step.
9. Do not touch Knowledge Graph logic, auth, or the Neo4j graph schema, except additive changes listed here (new evidence kinds).

## Generality (the engine must work on repos it has never seen)
The product promise: a user uploads ANY JS/TS repo and gets correct workflows on the first run, without the repo using any special names. Therefore:
- G1. No repo-specific code. No test-repo names, paths, function names, route strings or file names in non-test source. A test (`generality.test.ts`) greps non-test source for forbidden strings (`proshop`, `LoginScreen`, `PlaceOrder`, and any identifier the owner adds) and fails on a match.
- G2. Every detector is tied to a documented LIBRARY or FRAMEWORK pattern, never to a naming habit (never "functions called submitHandler"). Supported patterns are listed in `docs/framework-support.md` with a tier (below) and a link to the fixture that proves each one.
- G3. Benchmark of three different repos (see Owner inputs). Develop against two. The third is a hold-out: not opened, not scored, until the Step 5 gate, then scored once. The hold-out score is the one that decides GO.
- G4. Unsupported stacks fail honestly. If the detectors find no entry points, the UI says which stack was detected and that it is not supported yet (for example "Detected: Vue + Fastify. Flows not available yet"). Never an empty list without a reason.
- G5. The gold files are only an exam. They are never read by the engine and never shipped with the product. Users never provide one.

Framework support tiers (G2):
- Tier 1 (must work in this build): Express (routes, routers, mounts, middleware, `router.route().get().post()`), React Router (JSX `<Route>`, `createBrowserRouter`, `createRoutesFromElements`, nested wrapper routes such as protected-route components), `fetch`, `axios` (+ `axios.create` instances), Redux Toolkit Query (`createApi` / `injectEndpoints` / `builder.query|mutation`, generated hooks), TanStack React Query and SWR (calls inside `queryFn` / fetcher), JSX in `.js` files, higher-order handler wrappers (`asyncHandler(...)`, `catchAsync(...)`, `wrap(...)`) resolving to the inner function, Mongoose, Prisma, Sequelize, knex, pg/mysql2, Supabase client.
- Tier 2 (only if Tier 1 passes the gate; each needs its own fixture): Next.js (app router and pages router files, route handlers, server actions), NestJS (decorator controllers: `@Controller`, `@Get`, `@Post`, guards as middleware), Fastify, Koa, TypeORM.
- Tier 3 (not in this build, listed in IDEAS.md): Vue, Angular, Svelte, tRPC, GraphQL resolvers, WebSocket routes.

## Flow contract (v3) - the single shared shape
Define once in `backend/src/contracts/flow.contract.ts` (zod). A script `npm run sync:contracts` (in backend) copies it to `frontend/src/contracts/flow.ts` and a test fails if the two differ. The frontend must not hand-declare flow types.
- `Flow`: `id`, `title` (human name, see Naming), `languages` (`js|ts|python`), `actor` (`user|admin|system`), `entry` {kind, label, evidence}, `summary` (deterministic one-line trail, e.g. "Cart page -> POST /orders -> orders table"), `layers` (list of lanes touched), `score` (cross-layer score), `steps[]`, `edges[]`, `gaps[]`, `groups[]` (collapsed helper groups), `stats` {stepCount, helperCount, gapCount}, `reworded` (bool, default false), `titleOriginal`.
- `Step`: `id`, `kind` (`ui_event|page|navigation|state|route|middleware|handler|service|database|external|lifecycle`), `lane` (`page|route|service|data|external`), `label`, `entityId`, `evidence`, `origin` (`static|heuristic|llm`), `confidence` (0 to 1; static = 1, pattern-based = 0.6), `groupId?`.
- `Edge`: `id`, `from`, `to`, `kind` (`calls|http|db|navigate|emit|renders`), `label` (e.g. `POST /orders`).
- `Gap`: `afterStep`, `reason`, `candidates[]`.
- `Group` (collapsed helpers): `id`, `label` ("3 helper functions"), `stepIds[]`.

## Lanes (fixed, in this order)
`page` = Pages and components, `route` = Routes (API), `service` = Services and functions, `data` = Database, `external` = Notifications and external services (mail, SMS, payments, other packages).

## Owner inputs required (stop and ask if missing)
- Three different JS/TS repos in `REPOs/` (unzipped copies are fine): (A) the MERN ProShop sample, (B) a second repo with a different shape (for example Next.js or a Vite + Express + TypeScript app using axios or React Query), (C) a third, kept as the hold-out. For each, a gold file `gold/<name>.json` of 3 flows in the checkpoint format (Step 1b), written by the owner from reading the app, NOT generated from tool output. A and B are needed before Step 5; C is opened only at Step 5.
- For Step 9: one local Python backend repo (FastAPI, Flask or Django; ideally with a React frontend), with `gold/<name>.json` of 3 to 5 flows written by the owner.
- Decision thresholds locked in the build log before the first scoring run (proposed: recall >= 70%, precision >= 80%, order >= 80%, evidence failures = 0, and recall at least 15 points above the baseline measured in Step 1).

## Meaningful flows (rules that prevent onSelect / inline / onClose / handleChange / toggle menu / handle logout paths)
The old engine made every JSX handler a workflow. The new engine lists a flow only when a real user action reaches a real outcome. Implement these rules in the flow engine and lock them with tests.
- R1 Outcome required. A flow is listed only if it crosses a matched HTTP link, a database operation, an external call, or navigates to a resolved page route (a page-load fetch counts as "view" flow). Flows that only change local UI state (open/close modal, menu or dropdown, toggle, select, tab switch, theme, input change) are noise.
- R2 Pass-through handlers. A handler whose body only calls a prop callback (`onSelect(value)`, `onClose()`, `onChange(e)`) is not a root. Follow the callback one level: find where the component is rendered with that prop (`<Picker onSelect={fn} />`) and, if `fn` is resolved, use `fn` as the root with the parent component as context. If it cannot be resolved, it is noise.
- R3 Inline handlers never surface. `(inline)` is not a label anywhere. Internally the root is named `{Component} {event}`; the visible title always comes from the outcome (naming rules below).
- R4 Titles never come from handler names. A title or step label matching `^(on|handle|toggle|set|use)[A-Z]`, or containing `inline`, `L1`, `L2`, `ts`, `js`, `gap` is rejected by an automated lint. If no outcome-based title can be built, the flow is demoted to noise, not shown with a bad name.
- R5 Merge duplicates. Roots from the same page or component with the same outcome signature (same matched routes + same database operations + same navigation target) become ONE flow with a `triggers` list (e.g. "Submit button, Enter key"). A backend route flow is listed on its own (group "Backend flows", actor `system`) only when no UI flow crosses it.
- R6 Real but low-value flows (log out, contact form, theme with a server call) are kept, ranked low, and shown under "Other flows" with proper titles ("User log out flow"). They never fill Main flow slots when a deeper flow exists.
- R7 Main flows need at least 2 layers including an outcome layer. Show at most 25 Main flows by score, with "Show all" for the rest.
- R8 Lint in tests: across all fixtures and the MERN output, assert zero titles or labels match the forbidden pattern, every Main flow has an outcome, and report the noise rate (hidden roots / total roots) in the results file.

## Steps

### Step 0: Freeze, hermetic tests
- Tag `v1-baseline` (if missing), work on branch `build-v2.0`.
- Add `LLM_DISABLED=true` behaviour: `chatComplete` throws `LlmDisabled`; every caller already has or gets a deterministic fallback. Test setup forces it.
- Fix `journey.api.test.ts` so it never calls the network.
Check: backend and frontend tests all pass with the real `.env` present.

### Step 1: Gold harness and baseline (no behaviour change)
- `backend/src/gold/`: zod gold schema `{ repo, workflows: [{ id, entry: {kind, file, symbol|route}, steps: [{ kind, file, symbol }] }] }` and pure `scoreGold`. A predicted step matches a gold step when normalised file path and symbol are equal; greedy one-to-one. Metrics per gold workflow: recall = matched/gold steps, precision = matched/predicted steps, order accuracy = LCS(matched)/gold steps, evidence failures. Report = mean. Unit tests: perfect, partial, wrong order, extras, missing flow = 0, evidence failure.
- `npm run analyze:local -- <folderOrZip> --out out/<name>`: runs the pipeline WITHOUT Neo4j, Supabase, R2, LLM (in-memory graph path), writes `analysis.json` (graph summary, flows or journeys from the CURRENT engine). Never writes Neo4j.
- `npm run gold:candidates -- <name>`: writes `gold/<name>.candidates.md` listing detected entry points for the owner to label from. Never writes the gold file.
- `npm run score -- <name>`: scores `out/<name>/analysis.json` against `gold/<name>.json`, prints per-flow and average.
- Run on the MERN sample; record in the log: file count, node count, flows, time, and (once the owner provides gold) the BASELINE score of the current engine.
Check: scorer tests pass; analyze:local works offline; baseline recorded. Then pause until the owner delivers the gold file.

### Step 1b: Checkpoint gold format (replaces step-by-step gold as the main metric)
Writing every step by hand is slow and ties the score to naming. Use checkpoints instead. Gold per flow: `{ id, start: {file, symbol?}, route?: "METHOD /full/path", outcome: [{kind: "db"|"external"|"navigation", value}] }`. Example outcome values: `Order.save`, `stripe`, `/order/:id`. Scoring per flow: start found (a produced flow whose entry or first step is in that file), route found (a step or edge for that route inside the produced flow), outcome found (each listed outcome appears in the produced flow). Primary metrics: flow recall = flows with all checkpoints / gold flows; checkpoint recall = checkpoints hit / checkpoints; and precision of Main flows = Main flows that match a gold flow or pass the meaningful-flow lint / Main flows listed. Keep the older step-by-step schema as an optional extra, not required. The V1 baseline is re-recorded with the new metric. Update the thresholds in the log: GO needs flow recall >= 70% and checkpoint recall >= 80% on the hold-out repo, evidence failures = 0, Main-flow precision >= 80%.
Check: unit tests for the checkpoint scorer (all hit, route missing, outcome missing, extra flows, no produced flow).

### Step 2: Evidence extractors (additive only)
In the existing extractors, add or fix the Tier 1 patterns of the Generality section (and write `docs/framework-support.md` as you go, one fixture per pattern). Details:
- Parse JSX in `.js` files (not only `.jsx`/`.tsx`); files such as `App.js` and `index.js` must no longer be skipped.
- RTK Query: `createApi`, `apiSlice.injectEndpoints`, `builder.query|mutation` with `query: (arg) => ({ url, method, body })` or a URL string; link generated hooks (`useXxxQuery`, `useXxxMutation`, lazy variants) back to the endpoint so a component calling the hook is an HTTP call site.
- `createBrowserRouter(createRoutesFromElements(...))`, nested routes with `element={<Wrapper/>}` layout routes, index routes.
- Higher-order handler wrappers (`asyncHandler(fn)`, `catchAsync(fn)`) resolve to the inner function for the handler and call graph; Express `router.route('/').get(a).post(protect, admin, b)` keeps ordered middleware.
- Unsupported stack detection (G4): record detected stack and the reason when no entry points are found.
- HTTP: record the raw URL expression text, method, and base: `fetch`, `axios.get/post/put/patch/delete`, `axios(config)`, `axios.create({ baseURL })` instances and calls on them, one level of wrapper functions (a function whose body has one HTTP call and whose URL uses a parameter), and common data-fetching wrappers where the URL is a direct argument (`useQuery`/`useMutation` with a queryFn calling fetch/axios is already covered by the inner call).
- URL folding: literals, template literals (`${id}` -> `:param`), `+` concatenation, const references up to depth 4, strip origin/query/hash. Port the logic and tests from the V2 experiment (`fold-url`, `match-route`, `read-http-call`) as pure functions.
- Database: detect by import binding, not by method name alone. Mongoose (models created with `mongoose.model(...)` or imported from a file that does), Prisma (`prisma.<model>.<op>`), Sequelize, knex, pg/mysql2 (`pool.query`/`client.query`), Supabase client. Mark read vs write from the operation name. Calls on arbitrary objects named `find`/`delete` must NOT become database steps.
- External/notification: calls rooted at imports of known packages: stripe, paypal, razorpay, nodemailer, resend, twilio, mailgun, `@sendgrid/mail`, firebase-admin messaging, aws-sdk ses/sns, plus HTTP calls to absolute other-host URLs. Emit `external` evidence with the package name.
- Navigation: also read `<Link to>`, `<NavLink to>`, `<Navigate to>`, `navigate("...")`, `useNavigate` bindings, `history.push`, `router.push`, with literal or foldable targets; `res.redirect`. Match only by binding or import, never by callee name alone.
- Package usage: per file, the list of non-relative import package names (kept as evidence for the "uses" panel; they do not become flow steps unless matched above).
Check: fixtures for each pattern in `backend/src/test-fixtures/` with exact expected outputs; an unmatched URL yields a gap, never a guess; unrelated methods named `navigate`, `emit`, `find` produce nothing.

### Step 3: Flow engine (replaces buildWorkflows and buildJourneys)
New module `backend/src/services/flows/`. Pure functions over the graph + evidence (no Neo4j, no LLM, no I/O), unit-testable with fixtures.
1. Roots are candidate user actions (UI events, form submits, page-load fetches) and API route handlers, filtered by the 'Meaningful flows' rules R1 to R8. A root becomes a listed flow only if it reaches an outcome.
2. Trace each root along CALLS (depth limit 12, cycle guard, each function body entered once per flow). Cross the frontend-backend boundary only through a matched HTTP link (an `http` edge to the route handler's flow). Attach database, external, state and navigation steps that belong to visited functions, in call order, with branch order preserved when known.
3. Compose journeys: a UI flow whose navigation target is a known page continues into that page's own entry flows only when the user action is explicit (click or submit) and the target page is resolved. Keep a cap of 10 pages per journey.
4. Helpers: do not delete them. Consecutive service steps that are utilities (names matching format, clsx, cn, log, helper-like, pure re-exports) are collapsed into a `Group` the UI can expand. Routes, handlers, database and external steps are never collapsed.
5. Apply the 'Meaningful flows' rules. Noise roots are counted in `stats` (hidden: n) and viewable via "Show minor interactions", never listed as flows.
6. Rank: score = 3 points per HTTP link crossed + 3 per database write + 2 per database read + 2 per external call + 1 per page navigation + 1 per additional layer touched; subtract 3 when the flow touches fewer than 3 layers and is logout, contact, theme or similar. Final order: score descending, then title. No cap by step count. List grouping: "Main flows" (score >= 6 or 3+ layers) and "Other flows" (collapsed).
7. Limits: depth/step caps produce an explicit gap, never silent truncation.
8. Lanes per step kind: ui_event, page, navigation, state -> `page`; route, middleware, handler -> `route`; service function, lifecycle -> `service`; database -> `data`; external -> `external`.
9. Validation: drop any step whose entity does not exist or whose evidence lines are outside the file; count and log drops. Final check ensures zero evidence failures in output.
10. Naming (deterministic, see below) and `summary` trail.
Check: fixture tests lock expected flows, including a shop (UI -> POST /orders -> service -> DB write -> email -> navigation), a flow with an unmatched dynamic URL (gap), a long helper chain (collapsed, not deleted, route and save still visible), noise filtered, logout ranked low, determinism (two runs identical), stable ids, plus noise fixtures: pass-through `onSelect`/`onClose`/`onChange`, a toggle menu, an inline handler, a handleLogout that only navigates, two triggers with one outcome (merged), a design-system component whose prop is resolved one level up.

### Step 4: Persistence and API
- Migration `0003`: table `flow_results` (`repository_id`, `user_id`, `schema_version`, `flows jsonb`, `stats jsonb`, `computed_at`), `repositories.summary jsonb` (fileCount, languages, stack, nodeCount, relationshipCount, flowCount, analysedAt), `analysis_jobs.stage_detail text`, `analysis_jobs.stage_log jsonb` (array of `{stage, startedAt, endedAt}`). RLS on, owner-scoped, same pattern as existing tables.
- Worker computes flows after the graph is persisted (new stage `tracing_flows`) and stores them. A failure in flow tracing marks the job completed-with-warning (graph still usable) and records the reason.
- Endpoints (all `requireAuth` + `requireOwnedRepository`, using the shared middleware, not controller-local checks): `GET /api/flows?repositoryId=` (list: id, title, actor, summary, layers, score, gap count, group), `GET /api/flows/:flowId` (full flow), `GET /api/entities/:entityId/relations?repositoryId=` (uses and used-by lists, max 15 each, with file and symbol; Neo4j query scoped by repository and capped), `GET /api/repositories/:id/summary`.
- Remove the old `/api/journeys` and `/api/workflows` routes and services after the new tests pass (they remain in the `v1-baseline` tag). `/api/repositories/:id/source` stays.
Check: API tests with supertest for ownership (a second user gets 404), shapes validate against the contract, list returns instantly (no Neo4j or LLM call in the handler).

### Step 5: Score and fix round (GATE)
- Owner has supplied `gold/<name>.json`. Lock thresholds in the log, then run `analyze:local` and `score`. Record the table: baseline (Step 1) vs new engine.
- Miss analysis: every missed or extra step gets a category (parse failure, unresolved dynamic URL, missing detector, wrong effect heuristic, ranking/selection, gold label mistake).
- One fix round (cap: owner's stated days), then rescore once. Do not change thresholds or gold afterwards.
- Verdict per the locked rules. The agent states it; the owner decides. If the verdict is not GO, STOP and report; do not start the UI steps (6 to 8) or Python (9).
Check: results file `docs/build-logs/build-v2.0-results.md` matches scorer output; nothing estimated.

Hold-out (G3): after the fix round, score repo C once and record it as the deciding number. Do not tune on it afterwards.

### Step 6: Progress, timings, heartbeat
- The worker updates `progress`, `stage` and `stage_detail` during long stages: parsing reports files done / total every 25 files ("Parsing 120 of 540 files"), graph write, flow tracing ("Tracing flows 12 of 40"). Append to `stage_log` on stage change (start and end times). Update `locked_at` on every progress write so a live job is never reclaimed as stale.
- Stages (fixed list for the UI): `uploading`, `queued`, `downloading`, `extracting`, `parsing`, `building_graph`, `tracing_flows`, `completed`.
- Log per-stage durations (pino-style or existing logger) for later optimisation.
Progress also covers Python parsing once Step 9 exists.
Check: worker test with a fake long parse shows monotonically increasing progress and no stale reclaim; stage_log has one entry per stage.

### Step 7: Theme (whole frontend, V2 look)
Replace the dark indigo theme everywhere (public site, auth, dashboard, graph, report, coremation) with a light theme via CSS variables and Tailwind config tokens. Single source of truth: `frontend/src/theme/tokens.css` + `tailwind.config.js`.
- Colours: ink `#172033` (text), muted text `#475569` (never lighter), background gradient `#d9e6f7 -> #f6f1ea -> #e7f3ef`, card surface white at 90% opacity with a 1px slate-200 border, primary teal-800 `#115e59` (hover teal-900), accent amber for gaps `#b45309` on `#fef3c7`, success/warn/error tokens. All text sits on cards, never directly on the gradient.
- Typography: Manrope (self-hosted or bundled, with `Segoe UI, system-ui, sans-serif` fallback); body 15 to 16px, secondary text at least 13px, headings semibold, line height 1.5. Minimum contrast AA (4.5:1) for all text; add a small script `npm run check:contrast` that tests token pairs.
- Shape and depth: rounded-2xl/3xl cards, soft shadow (`0 8px 30px rgba(23,32,51,.08)`), subtle glass only where text stays on an opaque card.
- Restyle the D3 knowledge graph for the light theme (node colours per type with sufficient contrast, readable labels with a halo), the report tab, upload panel, auth screens and public pages.
- Responsive: usable from 360 px width to desktop; no horizontal scroll; panels stack on small screens.
Check: all existing frontend tests pass (update selectors only where classes changed); `check:contrast` passes; owner visual review.

### Step 8: Coremation UI (V2 structure)
Layout (no right sidebar anywhere):
1. Hero card (top): repository name, plus details (files, languages/stack, nodes, relationships, flows found, analysed at) and a "New upload" button. While the job runs, the detail fields show skeleton shimmer placeholders and fill in as data becomes available (from `repositories.summary`).
2. Extraction timeline (inside or directly under the hero, visible while analysing and collapsible after): the fixed stage list as a horizontal/vertical stepper. The active stage pulses, completed stages show a check and their duration (from `stage_log`), pending stages are muted; the detail text shows live ("Parsing 120 of 540 files"); the progress bar animates smoothly between polls; elapsed time ticks. Polling every 1 s while active. Errors show the reason and a Retry button (existing retry endpoint).
3. Left sidebar: flow list, search box, grouped as "Main flows" and "Other flows" (collapsed). Each item shows the human title (never L1/L2/ts/"0 gaps"), the one-line trail summary, small lane icons, and a "2 missing links" badge only when gaps exist. Selecting a flow loads `GET /api/flows/:id`. On small screens the list becomes a drawer.
4. Centre canvas (`@xyflow/react`; keep D3 only for the knowledge graph): five vertical columns with headers: Pages, Routes, Services, Database, Notifications and external. Steps are placed in their lane column, ordered top to bottom in execution order. Gap nodes are dashed amber with the reason. Collapsed helper groups appear as one node "3 helper functions" that expands in place on click. The hierarchy is expandable: a page or service node can expand to its file and symbols; package nodes (npm packages used) appear in the external lane when they are part of the flow.
5. Click a node: a floating card anchored to the node (closes on outside click or Esc; not a sidebar) showing label, file and line range (clickable: "View code" opens the code slice with the evidence lines highlighted, from the existing source endpoint), origin badge (Verified in code / Pattern match), and two lists loaded from `/api/entities/:id/relations`: "Uses" and "Used by". Clicking an item in those lists highlights it on the canvas when present, otherwise opens it as a new focus.
6. Arrows: every edge is directed with an arrowhead and a label (`POST /orders`, `writes orders`); animated flowing dashes travel from source to target (request direction). Playback: Play / Pause / Step / Restart / speed; the active step glows, the active edge animates, completed steps dim, the viewport follows the active step. Space and arrow keys. `prefers-reduced-motion` turns animation off and shows static arrows.
7. Empty/loading/error states for every panel; skeletons instead of spinners.
Check: component tests for list, canvas layout (lane placement), popover, playback state machine, skeleton to loaded transition; manual check on the MERN sample at 360 px, 768 px and 1440 px; owner visual approval.

### Step 9: Python support (own mini-gate; never blocks the JS/TS result)
Goal: a Python backend repo (optionally with a React frontend) goes through the same pipeline and produces the same flows, graph and UI. Same shapes: Python extractors emit the existing `GraphNode`, relationship and `workflowEvidence` shapes, so the flow engine, Neo4j service and UI need no Python-specific code (language is a field, not a branch).
- Parser: `web-tree-sitter` with the Python grammar (pure npm + wasm, works on Windows and in the worker; Python need not be installed). Add `.py` to `findSourceFiles`; keep the existing skip lists (`venv`, `.venv`, `__pycache__`, `site-packages`, `migrations` content is parsed but tagged) and the 800 KB file cap.
- Entities: File, Class, Function, Method (including `async def`, nested defs skipped, decorators recorded as metadata).
- Relationships: `IMPORTS` (absolute and relative modules resolved inside the repo; packages outside are recorded as package names), `CALLS` through an own resolver (module-level functions, `from x import y`, `self.method()` inside a class, instances assigned from a constructor in the same scope or module, class methods via the class name; anything else is recorded as unresolved with a reason, never guessed), `EXTENDS` (base classes resolved by import).
- Route evidence: FastAPI (`@app.get|post|put|patch|delete`, `APIRouter(prefix=)`, `include_router(prefix=)`, `Depends(...)` as ordered middleware), Flask (`@app.route(path, methods=[...])`, `Blueprint(url_prefix=)`, `register_blueprint(url_prefix=)`, `before_request`), Django (`urls.py` `path`/`re_path`/`include` composition, function views, class-based views, DRF routers/viewsets in basic form).
- Effect evidence, by import binding (not by method name): SQLAlchemy (`session.add/commit/execute/query`), Django ORM (`Model.objects.create/filter/get/save/delete`), psycopg and sqlite3 cursors, `requests`/`httpx`/`aiohttp` calls, `smtplib`/`sendgrid`/`stripe`/`twilio` and `celery .delay/.apply_async` (external), `redirect`/`RedirectResponse`/`HttpResponseRedirect` (navigation), `with` blocks and `close`/`commit`/`rollback` pairs (lifecycle).
- Linking: the Step 2 URL folding and route matching are language-neutral, so a React `fetch("/api/orders/" + id)` links to a FastAPI/Flask/Django route by method and normalised path.
- UI: no changes except a small language badge per node in the details popover.
- Gate 2 on the owner's Python gold repo: step recall >= 55%, evidence failures = 0, and Main flows pass the meaningful-flow lint. Below that, Python ships clearly labelled "Beta: some links may be missing" in the UI, and the shortfall is written to the results file. The JS/TS tag is not delayed by Gate 2.
Check: Python fixtures per framework (FastAPI, Flask, Django) with exact expected routes, effects and flows; a mixed React + FastAPI fixture links across the boundary; Python parsing of a 500-file synthetic tree finishes within the logged time budget with progress updates; unresolvable calls appear as unresolved, not edges.

### Step 10: LLM wording, decoupled (optional layer)
- `POST /api/flows/:flowId/reword`: sends only the flow's titles and step labels (no source), asks for a clearer title and one short sentence per step, keeps ids. Validator: ids must match exactly; lengths clipped (title 90, step 180); anything else is rejected and the deterministic text is kept. The result is stored in `flow_results` with `reworded: true` and the original title kept.
- UI: an "Improve wording" button on the flow header. Off by default. The client records the provider `usage` (tokens) per call in the log.
- The report and function-summary endpoints keep working; add a deterministic fallback to the report tab when the LLM fails (counts and risks from the digest, no model text) so the tab is never blank.
Check: tests with a fake LLM that adds ids, drops ids and returns malformed JSON are all rejected; no LLM call occurs in any GET.

### Step 11: Security hardening (small)
Reject ZIP entries that are symlinks; cap uncompressed size (200 MB), per-entry size (20 MB) and file count (20,000); stream the check from the central directory before extraction. CORS allow-list from env (`WEB_ORIGIN`); `express.json({ limit: "100kb" })`. Replace the sample Neo4j password in `.env.example` with a placeholder.
Check: tests for symlink, oversized, too-many-files, zip-slip archives (all rejected with clear errors, no temp files left).

### Step 12: Close
Delete the old workflow/journey services and their tests (recoverable from `v1-baseline`), update docs and the system map, write "how to run, score and debug", run backend and frontend tests, typecheck, build; final score table in the results file; tag `build-v2.0`.

## Deterministic naming rules (Step 3)
Title = `{Actor} {action} flow` in lower-case sentence style, e.g. "User checkout flow", "Admin add deal flow", "User submit query flow".
- Actor: `admin` if the route, page path, component or file path contains `admin`; `system` for backend-only routes with no UI caller (webhooks, cron, health); otherwise `user`.
- Action, in priority order: (1) a keyword dictionary on route, page, component and handler names (checkout, login -> "log in", logout -> "log out", register/signup -> "sign up", cart/add to cart, search, contact -> "send message", payment -> "pay", profile, upload, reset password); (2) HTTP verb + resource from the first matched call: POST -> "create {resource}" (or "submit {resource}" for forms), GET list -> "view {resources}", GET with param -> "view {resource} details", PUT/PATCH -> "update {resource}", DELETE -> "delete {resource}"; (3) the handler name split from camelCase ("handlePlaceOrder" -> "place order").
- Duplicates get the page appended: "User add to cart flow (Product page)". Never use L1, L2, ts, js, "gaps" as labels. The trail summary uses page names, `METHOD /path`, and table/package names.

## Acceptance (owner checks)
1. Upload the MERN sample ZIP: the hero fills in with skeleton shimmer, the timeline shows each stage live with durations, the flows appear in the left list with human names, in under the time recorded in the log.
2. Select "User checkout flow" (or the equivalent): the canvas shows the five lanes, animated directed arrows, expandable helpers, click-to-see "Uses / Used by", and a code view with highlighted lines. No right sidebar.
3. Score meets the locked thresholds, with zero evidence failures; every miss is categorised in the results file.
4. Knowledge Graph, Analysis Report, auth, upload and retry still work and use the new light theme.
5. No listed Main flow has a title or label like onSelect, inline, onClose, handleChange, toggle menu, handle logout, L1, L2 or ts; every Main flow reaches a real outcome (HTTP, database, external, or page navigation).
6. A Python backend ZIP (ideally with a React frontend) produces flows in the same UI, or Python is clearly labelled Beta per Gate 2.
7. Tests pass offline; tagged `build-v2.0`; `v1-baseline` still builds the old system.

## Out of scope (park in docs/IDEAS.md)
Languages other than JS/TS and Python, change-impact analysis, plan limits and payments, hosting, return-direction (response) arrows, persistent LLM caches, per-feature architectures, Neo4j replacement.