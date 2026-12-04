# CodeAtlas — System Overview (natural-language guide for AI tools)

CodeAtlas takes a JavaScript/TypeScript project (as a `.zip`), works out how that
project is built — its files, folders, classes, functions, methods and how they
connect — and turns the result into an interactive graph a developer can explore in
the browser. On top of that graph it adds an AI explanation layer that describes what
the static analysis already proved. The AI never decides what is in the graph; it only
reads measurements and code snippets the graph produced, and puts them into words.

This document is written in plain, natural language in three sections:

1. **Technology stack and how it executes** — what each technology is, the architecture at a
   glance, and the order in which the pieces pass work to each other.
2. **Every feature explained** — what each part of the product does, one by one.
3. **The complete project workflow** — the full journey of one repository, start to finish.

A note on current state: the project closed **Build 8.4**. Coremation draws **3–5 core user flows** from milestone evidence only (a click or page, a move to another page, a server call, a save). Helper functions stay off the map. Wording uses **xAI Grok** (`grok-4.7` at `https://api.x.ai/v1`) when `LLM_API_KEY` is set, and stays deterministic when it is not. **Build 9.1** (public site) is already in git. **Build 10** is the next open requirement. Per-build history below.

**Build logs:** Build 01 `build-01-prototype-test01.md` · 02 `build-02-kg-relevance-ui.md` ·
03 `build-03-graph-navigation.md` · 04 `build-04-analysis-reports.md` · 05 `build-05-coremation.md`
(closed) · 06 `build-06-auth-and-ownership.md` (closed) · 07 `build-07-upload-and-async-analysis.md`
(closed) · 08 `build-08-coremation-workflow-intelligence.md` (closed) · 8.1 `build-8.1-coremation-journeys.md` (closed) · 8.2
`build-8.2-coremation-journeys-engine.md` (closed) · 8.3
[`build-8.3-coremation-accurate-workflows.md`](./build-8.3-coremation-accurate-workflows.md) (closed) · 8.4
[`build-8.4-coremation-milestone-flows.md`](./build-8.4-coremation-milestone-flows.md) (closed). Build 9.1 is the public website (already in git). The next open requirement is Build 10
[`build-10-language-reach-and-worker-host.md`](./build-10-language-reach-and-worker-host.md).

---

## Section 1 — Technology Stack and How It Executes

### 1.1 The stack at a glance

| Layer | Technology | What it is used for |
| --- | --- | --- |
| Language / runtime | TypeScript on Node.js 18+ | One typed language from the API down to the browser |
| Web API | Express 5 + CORS | Serves the REST endpoints the dashboard calls |
| Upload handling | Multer 2 | Receives the uploaded ZIP file (50 MB limit) |
| Archive extraction | `unzipper` 0.12 | Unpacks the ZIP safely into a folder on disk |
| Code parsing | Babel (`@babel/parser`, `@babel/traverse`) | Reads each source file into an abstract syntax tree (AST) |
| Symbol resolution | TypeScript Compiler API | Builds one type-aware program so calls resolve to the real target |
| Graph database | Neo4j 5 + `neo4j-driver` 6 | Persists the graph (entities + typed relationships) |
| Config | `dotenv` | Loads `backend/.env` once, independent of the working directory |
| Accounts + database | Supabase **PostgreSQL** + `@supabase/supabase-js` 2.119 | Auth users, `profiles`, and `repositories` (ownership); scoped by Row Level Security |
| Authentication | Supabase **Auth** | Email/password signup, login, logout, session restore, and server-side access-token verification (JWT) |
| Object storage | Cloudflare **R2** (S3-compatible) + `@aws-sdk/client-s3` | Private storage of uploaded ZIPs; downloaded by the worker |
| Job queue + worker | PostgreSQL `analysis_jobs` + a separate Node worker (`backend/src/worker.ts`) | Durable async jobs, claimed atomically with `FOR UPDATE SKIP LOCKED` — **no Redis** |
| AI layer | Any OpenAI-compatible `chat/completions` endpoint. Default is **xAI Grok** (`https://api.x.ai/v1`, model `grok-4.7`) via the built-in `fetch` | Turns measured graph facts into readable text; no SDK, no extra packages |
| Frontend | React 18.3 + D3 7.9 + Tailwind CSS 3.4, built by Vite 5.4 | Interactive force-directed graph, animated journey concept map, and the tabbed dashboard |
| Testing | Vitest 5 (backend) / 2 (frontend), Supertest, Testing Library, jsdom | Automated tests for the pipeline, API, persistence and UI |
| Infrastructure | Docker Compose (Neo4j only) | One command to start a local Neo4j for the demo |

There are **three processes and three services**:

- `backend/` (**API**) — Express REST API that accepts uploads and serves graphs/jobs/AI results,
  runs on **http://localhost:5000**. It does not analyse code itself.
- `backend/` (**worker**) — a **separate `node dist/worker.js` process** that runs queued jobs;
  it must run persistently in production.
- `frontend/` — the browser dashboard, runs on **http://localhost:5173** (its dev server
  proxies any `/api/...` request to port 5000, so there are no CORS problems in development).
- **Supabase** — Auth + PostgreSQL (accounts, ownership, and the `analysis_jobs` queue).
- **Cloudflare R2** — private object storage for the uploaded ZIPs.
- **Neo4j** — runs on Bolt port **7687** (HTTP console on 7474). It is required for asynchronous
  graphs to be served back, because the in-memory fallback is per-process.

### 1.2 Architecture — who talks to whom

```
Browser — React 18 + D3 7 + Tailwind 3, Vite 5 (:5173)
   │  every request carries the Supabase session token
   ├─► Supabase Auth ......... issues + verifies the login token
   └─► Express API (:5000) ... verifies the token, enforces ownership
          ├─► Supabase PostgreSQL   profiles · repositories · analysis_jobs (the queue)
          ├─► Cloudflare R2         the uploaded ZIP, private
          ├─► Neo4j (:7687)         the knowledge graph
          └─► LLM endpoint          wording only (xAI Grok by default)

Worker — a SEPARATE Node process (node dist/worker.js)
          ├─ claims one job from Supabase PostgreSQL (FOR UPDATE SKIP LOCKED)
          ├─ downloads the ZIP from R2 → unzipper → Babel + TypeScript Compiler API
          └─ writes the graph to Neo4j and updates the job's real stage/progress
```

The API never runs an analysis itself; it only accepts uploads and serves results. The
worker is the only process that parses code and writes graphs.

### 1.3 How the stack executes (the hand-offs, in order)

1. **React (browser)** sends the ZIP with `POST /api/repositories/analyze` and the
   Supabase token.
2. **Vite's dev proxy** forwards `/api` to **Express** on port 5000. Express verifies the
   token, then **Multer** streams the file in; the backend checks the `.zip` extension and
   the `PK` magic bytes.
3. Express creates an **owned `repositories` row**, uploads the ZIP to **private R2**, and
   inserts an **`analysis_jobs` row** — then replies **202** with the repository + job ids.
   No parsing happens in this request.
4. The **worker** claims the pending job atomically, downloads the ZIP, and **`unzipper`**
   extracts it safely (zip-slip protected, descends into a single top-level folder).
5. **Babel** parses each source file into an AST; the entity extractor produces File,
   Class, Function and Method nodes (plus a short source snippet per function).
6. The **TypeScript Compiler API** builds one program over all files, so the relationship
   extractor resolves what each import and each call really points at and emits edges
   (CONTAINS, IMPORTS, CALLS, EXTENDS) with provenance.
7. The **graph builder** adds the Repository and derived Directory nodes, de-duplicates,
   drops dangling/duplicate/self edges, and a **scope pass** tags each file's category and
   default-view relevance. Per-file **workflow evidence** (routes, requests, UI events,
   navigation, DB/state, control flow, call occurrences) is stored on the File nodes.
8. The worker writes the graph to **Neo4j**, scoped to that repository (best-effort — if
   Neo4j is down the job records `graphPersisted: false`), and updates the job's real
   **stage/progress** in PostgreSQL.
9. The dashboard polls `GET /api/jobs/<id>`; on completion it loads
   `GET /api/graph?repository=<id>` and **React + D3** render the force-directed graph.
10. When the user opens an **AI feature (report, function summary, journey wording)**, the
    backend reads the stored graph, builds a small measured summary, and sends it to the
    **OpenAI-compatible LLM endpoint**. The model returns text only — it never decides what
    is in the graph.

A key architectural rule runs through all of this: **the backend builds the graph, the
frontend only renders what the API returns.** The frontend never constructs graph
semantics on its own. Physical machine paths are also kept separate from the
repository-relative paths used in graph IDs, so no machine-specific path ever leaks into
the graph.

---

## Section 2 — Every Feature Explained

### 2.1 ZIP upload and safe ingestion
The user picks a `.zip` in the **UploadPanel** and clicks **Analyze repository**. The
backend rejects anything that is not a genuine ZIP up front (checking both the file
extension and the `PK` magic bytes), so a `.rar`, `.7z` or renamed file returns a clear
HTTP 400 instead of a confusing parser error. A valid archive is extracted into a
timestamped folder; every entry is checked so a malicious `../../` path (zip-slip) is
skipped. If the archive contains a single top-level folder (the usual "project folder"
layout), the analyser descends into it to find the real repository root. After analysis
the temp upload and the extraction folder are deleted (set `KEEP_EXTRACTED=true` to keep
them for debugging).

### 2.2 The static analysis pipeline (the core engine)
This turns source code into a graph, in four phases:

- **Phase 1 — parse and extract entities.** Every `.ts/.tsx/.js/.jsx` file is parsed with
  Babel (plugins chosen by file extension). Each file always yields a **File** node;
  classes, function declarations, class methods, and — importantly — `const x = () => {}`
  / `const f = function () {}` / hook-wrapped `const x = useCallback(() => {}, [])`
  declarations all become **Function** entities. Function nodes also capture a short
  `sourceSnippet` of their real code, so the AI features can describe the implementation
  even after the ZIP has been deleted.
- **Phase 2 — build a type program.** One TypeScript Compiler API program is created over
  all files, which is what lets calls resolve through real type information rather than
  string matching.
- **Phase 3 — extract relationships.** Edges are emitted with provenance: **CONTAINS**
  (file → class, class → method, file → function), **IMPORTS** (a relative import resolved
  to a real file, including ESM `.js` imports that point at `.ts` sources), **CALLS**
  (each call resolved to its true target; nested calls like `outer(inner())` resolve to the
  innermost one), and **EXTENDS** (matched by class name, same file first). Each edge
  records *how* it was found: `derived`, `resolved`, or `name-match`.
- **Phase 4 — assemble and validate.** The graph builder creates the Repository node,
  derives Directory nodes from file paths, de-duplicates nodes, and removes dangling
  edges, self-loops and duplicates. Then the scope pass annotates relevance.

Fault tolerance is built in: a file that fails to parse is logged and skipped rather than
aborting the whole run, and an error in one file's relationships cannot stop the others.
Unresolved imports and calls are simply omitted or recorded — never guessed.

### 2.3 Workflow evidence (Build 05 groundwork)
Rather than adding new node or edge types, each **File** node carries a bounded JSON blob
called `workflowEvidence`. It contains Express route registrations (`router.get("/x", …)`),
`app.use("/prefix", router)` mounts, outbound HTTP requests (`fetch`, axios-style), the
control-flow shape of each callable (if/else-if/else, switch, ternary, try/catch/finally,
throw, return, loops — with the real condition text sliced from the source), unresolved
calls (with a reason), and recursive "self calls". Every `CALLS` edge also keeps every
concrete call site as an `occurrence` (line, column, branch kind, condition, awaited flag,
and source-order sequence). Storing this as evidence means the graph, filters, search and
reports stay exactly as they were — nothing existing breaks.

### 2.4 Neo4j persistence with an in-memory fallback
The finished graph is written to Neo4j. Labels and relationship types come from
allow-lists, so code content can never inject Cypher. Re-analysing a repository deletes
only that repository's nodes first, so writing is idempotent and other repositories are
untouched. Persistence is **best-effort**: if Neo4j is down, the write is skipped with a
warning and the graph is still returned (with `persisted: false`). To keep the features
working in that case, the backend also keeps the most recent graphs **in memory**
(`graph.store.ts`, up to 8 repositories); the graph-read functions fall back to that
in-memory copy when Neo4j is unavailable or empty. This is why the app is fully usable
without a database.

### 2.5 The REST API
All routes are mounted under `/api`; only `GET /health` is public. Everything else requires a
verified Supabase token, and every repository-scoped route additionally verifies that the caller
owns that repository.

- **Core:** `GET /health` · `GET /repositories` · `GET /graph?repository=<id>` ·
  `POST /repositories/analyze` (ZIP → 202 + job)
- **Auth:** `GET /auth/me`
- **Jobs (Build 07):** `GET /jobs` · `GET /jobs/:jobId` · `POST /jobs/:jobId/retry`
- **AI (Build 04):** `GET /analysis?repository=<id>` · `GET /analysis/function?repository=<id>&nodeId=<id>`
- **Coremation workflows (Build 05–08):** `GET /workflows` · `GET /workflows/:id` ·
  `POST /workflows/:id/refine` · `POST /workflows/:id/explain`
- **Journeys (Build 8.2–8.3):** `GET /journeys?repositoryId=<id>` · `GET /journeys/:id` ·
  `POST /journeys/:id/explain`
- **Secure source (Build 08):** `GET /repositories/:repositoryId/source?path=&start=&end=`
  (reads only files present in that repository's analysed graph, from the private R2 archive)

### 2.6 Knowledge Graph tab (the main view)
A D3 force-directed graph: zoom, pan, drag nodes, click to select, and neighbour
highlighting that dims everything unrelated. Labels are shown for all nodes on small
graphs and thinned to the important types on large ones. There is an explicit **Fit
graph** action, and view state (zoom, pan, dragged positions) persists across filter
changes, searches and tab switches; a fresh layout is auto-fitted once, only when a
different repository is loaded.

- **Filters** (reversible, never mutate the source graph): scope Application ↔ Full, a single
  combined **Show** list of node types + relationship types, and a "focus selected plus
  neighbours" mode. Connecting lines are drawn pure white.
- **Search**: a full-width bar pinned at the top of the graph panel; find any node by name or path,
  jump to it, and — if it is currently hidden by filters — offer to reveal it by relaxing exactly
  the filters that exclude it.
- **Architectural icon overlay** (experimental, visualisation-only): small heuristic icons
  for roles like database / auth / api, clearly labelled as guesses that may be wrong.
- **Details panel**: clicking a node shows its type, file path, line range, and its
  outgoing and incoming relationships (each clickable, so you can walk the graph). For a
  **Function** node it also shows an AI **Core purpose** line (see 2.8).

### 2.7 Analysis Report tab (AI)
The backend measures the stored graph (node/relationship counts, files per category,
fan-in/fan-out leaders, largest files, busiest directories, import-cycle count) into a
compact digest, then asks the LLM for a structured **scalability and sustainability
report**: a summary, two 0–10 scores with verdicts and severity-tagged factors,
strengths, risks, prioritised recommendations, and explicit limitations. The result is
normalised and capped server-side. The profile is grounded only in measured metrics — the
model is told never to invent files or numbers.

### 2.8 "Core purpose" function summaries (AI)
When a Function node is selected, the backend takes that function's captured
`sourceSnippet` plus its callers and callees (from CALLS edges) and asks the LLM for a
single-sentence, ≤ 25-word description of the function's purpose. This is the other
grounding route: it reasons over the real implementation text, not just counts.

### 2.9 Coremation — candidate workflows (the deterministic engine, Build 05)
Under the UI, Coremation reconstructs **candidate workflows** deterministically from the graph and
its workflow evidence. It finds entry points (route handlers, exported callables, UI event handlers,
frontend routes), walks the ordered and branch-aware CALLS occurrences while breaking cycles, and
follows a client request across the HTTP boundary into its route handler — so one workflow can span
frontend and backend. Every step carries `file:line`; anything unresolved or ambiguous is kept and
marked, never guessed. These workflows are what the journey layer (2.17–2.18) is built from.

### 2.10 AI safeguards and cost control (applies to 2.7–2.9)
The API key lives only in the gitignored `backend/.env` and is read only in the backend.
Both system prompts declare repository content to be **data** whose embedded instructions
must never be followed (prompt-injection defence). Report and summary results are cached
by repository + model id + prompt version (+ a graph signature for reports), concurrent
duplicate requests share one in-flight call, and a successful re-analysis invalidates the
caches — so a changed graph can never serve stale AI output. Provider errors map to clear
messages (401/403 → configuration message, 429 → retriable 503, timeouts → 504). Because
reasoning-capable models otherwise spend the token budget on hidden reasoning and return
empty text, every request sends `reasoning_effort: "low"`.

### 2.11 Automated tests
Vitest suites cover the backend (API smoke and validation, a fixture-driven pipeline,
module resolution, classification, scope, graph building, LLM boundary, and a gated live
Neo4j round-trip that self-skips when the database is down) and the frontend (pure filter/
search/layout/coremation logic plus component interaction tests). They now also cover
authentication and two-user ownership, using mocked Supabase clients so **no real credentials
are needed** to run them. The suites currently run **27 backend files / 197 tests** and **15 frontend files / 107 tests**, all green.

### 2.12 Accounts, authentication and session (Build 06)
A user creates an account (name, email, password) or logs in on a CodeAtlas-styled screen;
Supabase sends a confirmation email when confirmation is enabled. The session is persisted and
restored after a browser refresh, so a logged-in user returns straight to the dashboard. A
"forgot password" link sends a reset email, and the recovery link opens a "set a new password"
screen. Logout clears the session and returns to the login screen. The dashboard is a protected
boundary: without a session, only the login screen is reachable.

### 2.13 Repository ownership and multi-tenancy (Build 06)
Every uploaded repository is owned by the signed-in user, stored in Supabase PostgreSQL
(`repositories`, with the account in `profiles`). The repository's **UUID is the stable, unique
identifier** used to scope the graph in Neo4j, the in-memory fallback and the AI caches — the
human name is display only. Every graph, report, function-summary and Coremation request first
verifies that the caller owns the repository (else a non-disclosing 404), so one account can
never read, re-analyse or delete another account's data. The previous password-less,
single-tenant behaviour (a global graph endpoint and a global repository list) is gone.

### 2.14 Asynchronous upload and the analysis worker (Build 07)
A ZIP upload no longer waits for analysis. The API stores the archive in **private Cloudflare R2**
(key `repositories/{userId}/{repositoryId}/source.zip`) and creates an `analysis_jobs` row, then
answers **202** with the repository and job ids. A **separate worker process** claims the pending
job atomically (`FOR UPDATE SKIP LOCKED`, via the `claim_analysis_job` SQL function), downloads
the ZIP, extracts it safely, runs the existing analysis pipeline, persists the graph and updates
the job's real **stage** and **progress** in PostgreSQL. Jobs retry in a bounded way (default 3
attempts); a job whose worker died is recovered after a stale timeout; permanent failures (an
unreadable archive, or one with no supported files) are not retried. The dashboard shows the job's
persisted status (queued / processing / completed / failed) with its real stage, and resumes
tracking after a refresh — never a simulated progress bar. There is **no Redis or other queue
infrastructure**; PostgreSQL is the queue.

### 2.15 Workflow evidence v2, ranking and source navigation (Build 08)
Coremation's source of evidence is extended with **JSX UI events**, **frontend navigation**
(React Router / `navigate`), **Mongoose/MongoDB operations** and **local `useState`** — extracted
statically and stored as optional evidence on `File` nodes (`schemaVersion: 2` only when present;
older graphs stay `v1`/`none`). Workflows are now entry-classified (`ui_event`, `frontend_route`,
`api_route`, `exported_callable`), can include database/state/navigation steps and a
return/completion path, are deduplicated and **evidence-validated** (a step whose entity is not in
the graph is dropped, never shown). Each workflow carries a deterministic `rankingScore` and an
evidence-derived `confidence`; the discovery panel shows the top three with **Show more**. A step
can **open its source** through an ownership-checked endpoint that serves only files present in
that repository's analysed graph (read from the private R2 archive), and an optional, validated
**AI explanation** may describe — but never alter — the deterministic workflow. DB detection is
deliberately conservative so unrelated `find`/`create`/`save` methods are not mistaken for
database access.

### 2.16 Business-journey explorer (Build 8.1)
Coremation's interface is now a journey explorer, not a call-path viewer. The app sidebar stays on
the left; the **selected journey** fills the centre and the **3–5 discovered journeys** sit on the
right. All technical vocabulary is removed from the default view (no entry types, step badges,
evidence, confidence or graph limits). Steps are described in plain sentences derived from the code
(`frontend/src/coreFlow.ts`): a route becomes "Creates an order", a database call "Saves the Order",
a navigation "Opens receipt", and a conditional step shows "If …". The journey animates automatically
with a single **Replay** action, a selected step shows a one-line explanation plus **View code**
(the secure source endpoint), and pure utility call chains are tucked under a collapsed **More
technical paths** section. One subtle honesty line states the view is reconstructed from code, not a
live recording. (Build 8.2 later replaced this with the journey concept map — see 2.17–2.18.)

### 2.17 Business-journey engine and concept map (Build 8.2)
Coremation now builds **journeys**, not just call paths. `backend/src/services/workflow/journey.service.ts`
groups each workflow's ordered steps into business stages (`user_action`, `processing`, `backend`,
`data`, `decision`, `outcome`), draws stage edges and branches, and merges separate workflows only
when they share at least two real graph entities (this early rule marked every merged journey
`partial`; Build 8.3 replaced it — see 2.18).
`journey-validation.ts` drops any stage whose entity is not in the graph, and `GET /api/journeys` /
`/api/journeys/:id` expose the result (ownership-checked). An optional Grok layer
(`journey-presentation.service.ts`) may re-word existing stage ids and never alters structure, with a
deterministic fallback. The frontend renders a full-size, pannable/zoomable SVG concept map with
auto-play + Replay, large stage cards, branch edges, and a click-through explanation card showing
Before/After, evidence and secure source access.

### 2.18 Accurate multi-page workflows and the animated concept map (Build 8.3)
Coremation no longer fragments a multi-page app into separate call paths. A new frontend **route
table** (`backend/src/services/workflow/route-table.ts`) maps a normalised URL path to the page
**entity** that path renders, using only entities already in the graph (same-file function first,
then a unique repository-wide match; anything ambiguous is left unresolved, never guessed).
`navigation.extractor.ts` now reads the page component from `element={<Page/>}` / `Component` /
`component`, records `<Route index>`, and walks nested `createBrowserRouter` children. `buildJourneys`
resolves each flow's static `navigate()` targets through the route table and **chains** the flows it
connects into one journey (ordered by navigation depth, with a connecting edge), computes
completeness from evidence (no more forced `partial`), and falls back to the full-reach path when a
guarded handler's unconditional main path is a single step. Every journey carries a deterministic
`pathSentence` — the whole flow in plain language. The map is now animated: a glow filter, edges that
draw themselves in, a travelling glow dot, dashed branch edges, Play/Pause/Replay and 0.5×/1×/2×
speed controls (all respecting reduced-motion). Clicking a point opens an animated card showing the
short description, the **whole flow** (current stage highlighted), Before/After, evidence and
**View code**; a second click (or Escape / click-outside) animates it closed. The unused
`frontend/src/coremation.ts` playback engine and its tests were removed. No new dependency, no DB
migration, no graph-schema change.

---

## Section 3 — The Complete Project Workflow (start to finish)

This is the whole journey of one repository through the system.

**Step 1 — Start the system.** Three commands are needed (there is no root `package.json`):
the API (`cd backend && npm run dev` → port 5000), the **worker**
(`cd backend && npm run dev:worker` — required, or uploads never get analysed), and the
frontend (`cd frontend && npm run dev` → port 5173). Neo4j is started separately
(`docker compose up -d neo4j`, Neo4j Desktop, or Aura). Without Neo4j the app still runs, but
the worker's graph is not visible to the API process, so asynchronous graphs need it. The
required `backend/.env` holds the Neo4j connection details, the `R2_*` storage keys, the
optional `LLM_API_KEY` (with `LLM_API_BASE_URL`, `LLM_MODEL`, `LLM_API_TIMEOUT_MS`), and the
`SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY` / `SUPABASE_SECRET_KEY` values (Supabase's current
key names); `frontend/.env.local` holds `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY`.
Use `127.0.0.1` rather than `localhost` for Neo4j to avoid an IPv6 connection-refused. Both
migrations in `backend/supabase/migrations/` must be applied.

**Step 1b — Create an account and log in.** The dashboard is protected. A new user signs up
(name, email, password) and confirms their email if confirmation is enabled; returning users
log in, and the session is restored automatically after a refresh. Only then is the dashboard
reachable.

**Step 2 — Upload and queue.** The user chooses a `.zip` and clicks **Analyze repository**. The
browser sends the Supabase access token and POSTs the file to `/api/repositories/analyze`; Vite
proxies it to Express; the backend verifies the token, checks the ZIP extension and `PK` magic
bytes, creates a repository record owned by that account, uploads the archive to **private
Cloudflare R2** storage and creates an `analysis_jobs` row — then replies **202** with the
repository and job ids. No analysis happens in this request.

**Step 3 — The worker processes the job.** A **separate worker process** atomically claims the
pending job (`FOR UPDATE SKIP LOCKED`), downloads the ZIP from R2, extracts it with `unzipper`
(zip-slip protected, descending into a single top-level folder if present), and updates the job's
real stage and progress in PostgreSQL as it goes (downloading → extracting → parsing →
persisting). It then runs the pipeline (Step 4) and persists the graph (Step 6).

**Step 4 — Analyse the code.** The pipeline orchestrator runs four phases: it scans the
source files (skipping `node_modules`, `dist`, `.git`, etc.), Babel-parses each one and
extracts entities; it builds one TypeScript program; it extracts relationships (CONTAINS,
IMPORTS, CALLS, EXTENDS) with provenance; and it assembles and validates the graph
(Repository + Directory nodes, de-duplication, dangling/self/duplicate edge removal). It
also captures workflow evidence per file (routes, requests, control flow, call
occurrences) and a source snippet per function.

**Step 5 — Annotate relevance.** A final pass tags each File node with a category
(source / test / config / fixture / generated / declaration) and marks every node with
whether it belongs in the default "Application" view. This only annotates — it never
removes anything.

**Step 6 — Persist (best effort).** The worker writes the graph to Neo4j, scoped to this
repository. If Neo4j is unreachable the write is skipped and the job records
`graphPersisted: false` — note the worker's in-memory copy is **not** visible to the API process,
so asynchronous graphs need Neo4j.

**Step 7 — Track and render.** The dashboard polls `GET /api/jobs/<id>` and shows the job's real
status, stage and progress (a refresh resumes it from the backend). On completion it loads
`GET /api/graph?repository=<id>` and renders the **Knowledge Graph** tab: the force simulation
settles, the view auto-fits once, and the user can zoom, pan, drag, click, filter, and search.

**Step 8 — Explore the graph.** Clicking a node opens the **Details panel** with its
metadata and its outgoing/incoming relationships, each clickable to keep walking the
graph. Filters and search make large graphs manageable; the experimental icon overlay can
be toggled for a visual hint of architectural roles.

**Step 9 — Read the AI report.** Switching to the **Analysis Report** tab asks the backend
to build the metrics digest and generate the scalability/sustainability report. The
backend reads the stored graph (Neo4j or the in-memory fallback), grounds the prompt in
the measured numbers, calls the LLM, normalises the JSON reply, and returns it. The tab
shows the six sections with severity chips and a regenerate action; the result is cached
until the graph changes.

**Step 10 — Summarise a function.** Selecting a **Function** node triggers a request for a
one-line **Core purpose** summary, grounded in that function's captured source snippet and
its CALLS context. It appears below the node's statistics, with loading and error states,
and is cached per repository + node.

**Step 11 — Reconstruct and watch business journeys (Coremation).** Opening the **Coremation**
tab asks the backend to reconstruct candidate workflows from the graph and its evidence, resolve
each flow's navigation targets through the route table, and chain the page flows into end-to-end
**business journeys** (stages, edges, branches, evidence-derived completeness). The tab renders a
full-size, pannable/zoomable concept map with glowing, self-drawing edges, a travelling glow dot and
a live sweep (Play/Pause/Replay/speed). Clicking a point opens an animated card with a plain-language
description, the **whole flow**, Before/After, evidence and **View code**; a second click (or Escape /
click-outside) animates it closed. An optional, validated Grok layer may re-word journeys/stages but
never changes structure. All motion is local and respects reduced-motion.

**Step 12 — Reload later.** The user can leave and come back: after a job completes the dashboard
loads the graph, and reopening an active job resumes it — `GET /api/graph?repository=<id>` (after
checking ownership) reads the graph back from Neo4j (or the in-memory fallback). The manual
"Load stored graph" button was removed; loading follows the job lifecycle.

**In one line:** sign up and log in (Supabase Auth) → upload a ZIP owned by your account → store
it in private Cloudflare R2 and queue a PostgreSQL job → a separate worker claims it and safely
extracts → parse with Babel and resolve symbols with the TypeScript Compiler API → build and
validate a typed knowledge graph with call occurrences and workflow evidence → persist it to Neo4j
→ the dashboard tracks the job's real status and loads the graph when it completes → explore it as
an interactive graph, read an AI scalability/sustainability report, get AI one-line function
summaries, and watch evidence-backed **business journeys** on an animated concept map — with the AI
strictly describing what static analysis already proved.

> **Compatibility note.** Graphs persisted **before Build 06** were keyed by repository name and
> are therefore unowned: no account can reach them, and re-analysing a repository under an
> account creates a fresh, owned record. This is intentional — nothing is migrated silently.
