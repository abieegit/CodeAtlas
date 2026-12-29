# Build Log — Build 8.3 — Coremation accurate multi-page workflows + animated concept map

| Field | Value |
| --- | --- |
| Unique file name | `build-8.3-coremation-accurate-workflows.md` |
| Build | 8.3 |
| Status | **Closed** (Build 8.4 follows) |
| Date | 2026-11-25 |
| Scope | Frontend route table + navigation→page resolution, evidence-based multi-page chaining, honest completeness, deterministic whole-flow sentence; animated glowing concept map with a toggle explanation card |
| Result | Backend **27 files / 197 tests** passing + typecheck clean; frontend **15 files / 107 tests** passing + build clean |

## Objective
Stop Coremation showing fragmented call paths. Resolve a URL back to the page component it
renders, chain page flows into one end-to-end business journey using only real `navigate()` /
`<Link>` / `<Route>` evidence, and present it as a glowing, live-animated concept map whose points
open an animated card with the whole flow in plain language (and close on a second click).

## Root causes fixed (all verified in code)
- `parser/navigation.extractor.ts` set `componentName` to the JSX element name of the `<Route>`
  *itself* (`"Route"`), so `<Route element={<Page/>}>` / `component={Page}` was never read.
- `route-def` navigations were excluded from workflow steps, and a `navigate()` target was never
  linked to the page it opens — so no cross-page chain could form.
- `createBrowserRouter` nested `children` and `<Route index>` produced nothing.
- `journey.service` merged only on ≥2 shared entities and **hard-coded `completeness: "partial"`**
  for every merged journey.
- `orderedSteps` used only `path:main`; guarded handlers collapsed to a single step.
- The frontend never rendered branches, had no glow/motion, and the explanation card had no
  enter/exit animation and no toggle.

## What was implemented

### 1. Frontend route table (new)
`backend/src/services/workflow/route-table.ts`:
- `buildRouteTable(graph)` maps a normalised path → the page **entity** that path renders, using
  only entities already in the graph: same-file `function:<file>:<Name>` first, then a unique
  repository-wide function by name, then a unique file by basename. Anything ambiguous is left
  unresolved — never guessed.
- `pathShape` turns dynamic segments (`:id`, `*`, numeric, UUID) into `*`, so `/checkout/42`
  resolves against `/checkout/:id`.
- `resolvePathToEntity`, `entityPath`.

### 2. Navigation evidence fixes
`parser/navigation.extractor.ts`:
- Reads the page component from `element={<Page/>}`, `Component={Page}` and `component={Page}`.
- Records `<Route index>` against its parent path, and walks **nested** `createBrowserRouter`
  `children` with joined paths.

### 3. Evidence-based multi-page chaining
`services/workflow/workflow.service.ts` + `journey.service.ts`:
- Navigation steps now carry their static `targetPath`; `buildJourneys` resolves each flow's exit
  targets through the route table and links a flow to any flow whose entity contains that page.
- Chained flows are ordered by navigation-depth and merged into **one** journey, with a connecting
  `navigation` edge between the pages, so the visual is one continuous flow.
- Completeness is now **computed from evidence** (truncated or a used step unresolved/ambiguous),
  not forced. The legacy shared-entity merge remains as a fallback.
- `orderedSteps` falls back to the full-reach path when the unconditional main path is a single
  step, so guarded handlers still show their real chain.
- Each journey gets a deterministic `pathSentence` — the whole flow in plain language.

### 4. Animated concept map (frontend)
`components/CoremationView.tsx` + `index.css`:
- **Glow**: an SVG `journey-glow` filter (Gaussian blur + merge) on the active edges and cards, with
  a CSS pulse.
- **Live flow**: directional edges draw themselves in (`stroke-dashoffset` animation, staggered by
  stage order) on load/replay, plus a **travelling glow dot** riding the active edge
  (`<animateMotion>`), all restarting on **Replay**.
- **Branches**: branch edges render dashed and are queryable (`data-branch`).
- **Controls**: Play/Pause, Replay, speed `0.5×/1×/2×`, Fit. Everything respects
  `prefers-reduced-motion` (no motion, final state shown).
- **Explanation card**: anchored next to the clicked point, with a scale/opacity **enter and exit
  animation**, showing the short description, **"The whole flow"** chips (current stage
  highlighted), Before/After, evidence and **View code** (secure source endpoint). It **toggles**
  closed on a second click, and also closes on **Escape** and click-outside.
- Dead code removed: the unused `frontend/src/coremation.ts` playback engine and its two test files
  (only their own tests imported it).

## Files
- **New backend:** `services/workflow/route-table.ts`; test `__tests__/route-table.test.ts`.
- **Modified backend:** `parser/navigation.extractor.ts`, `services/workflow/workflow.types.ts`
  (`targetPath`), `workflow.service.ts` (set `targetPath`), `journey.types.ts` (`pathSentence`),
  `journey.service.ts` (route table, chaining, ordered merge, computed completeness),
  `journey-presentation.service.ts` (`path`), `__tests__/evidence.extractors.test.ts`.
- **Modified frontend:** `components/CoremationView.tsx` (concept map + card), `index.css`
  (keyframes/filters), `workflow.ts` (`pathSentence`, `targetPath`),
  `components/CoremationView.test.tsx`.
- **Removed frontend:** `coremation.ts`, `coremation.test.ts`, `coremation.build08.test.ts`.
- **Docs:** this log, `docs/build-logs/README.md`.
- **No DB migration, no Neo4j schema/relationship change, no new dependency, no backend API shape
  change** (only additive optional fields).

## Verification (actual)
- Backend `npx tsc --noEmit` clean; `npx vitest run` **27 files / 197 tests passing**;
  `npm run build` clean.
- Frontend `npx tsc --noEmit` clean; `npx vitest run` **15 files / 107 tests passing**;
  `npm run build` clean.
- Existing auth/ownership/R2/Neo4j/workflow suites unchanged and green.

## Honest limitations
- Component resolution prefers a unique name; when two components share a name the path is left
  unresolved rather than guessed (conservative).
- Only static navigation targets chain; a `navigate(someVariable)` stays a single, honest step.
- Branch *outcome paths* (`journey.branches`) are represented by their dashed branch edges in the
  map; they are not drawn as separate outcome lanes yet.
- Still a static reconstruction — the UI states it is not a live recording.

## Manual check
Upload + analyse a React Router repo with several pages (login → dashboard → checkout …), open
Coremation: one journey should span the pages, branches should glow/animate, a point click should
open the animated card with the whole flow, and a second click should animate it closed.

## Out of scope
Change Impact Analysis, runtime tracing, new AI agents, new DB/graph engine, new animation library,
payments/subscriptions.
