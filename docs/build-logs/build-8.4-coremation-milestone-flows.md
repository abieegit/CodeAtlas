# Build Log — Build 8.4 — Coremation milestone flows (closes Build 8)

| Field | Value |
| --- | --- |
| Unique file name | `build-8.4-coremation-milestone-flows.md` |
| Build | 8.4 |
| Status | **Closed** (this closes the Build 8 series) |
| Date | 2026-12-05 |
| Scope | Milestone-only user flows, ranked entry budgets, plain-language concept-map card, xAI Grok wording, faster ZIP analysis |
| Result | Backend **27 files / 198 tests** passing (one parallel `EBUSY` on `extracted/` re-ran clean); frontend **19 files / 129 tests** passing |

## Why the previous map stayed under 20%

The journey layer was already drawing an animated map, but the steps were still the raw call chain. `buildWorkflows` filled its budget with whatever it saw first, then kept the **longest** chains. To an AST, `formatDate` and `processPayment` are both calls, so the sidebar showed names like `handleSubmit` with two or three helper points. That is not a user journey.

Three limits were checked in the code and fixed only where they were actually blocking the map:

1. **No entry vs noise.** Entry order was API routes, then exported functions, then clicks. Clicks were often never built. Ranking then rewarded length.
2. **Framework routes.** Next.js `app/**/page.tsx` and `pages/**` were already mapped in `route-table.ts` (Build 8.4 start). Dynamic segments `[id]`, `:id`, and `` `${id}` `` now share one shape, so `fetch("/orders/42")` can meet the page or route.
3. **HTTP islands.** The existing request→route stitcher is unchanged. It already joins `fetch("/api/orders")` to `router.post("/orders")` when both sides are static strings. It still cannot see a URL built only at runtime. That case stays unresolved rather than invented.

Python and SQL were **not** added. An e-commerce flow made of React, `fetch`, and a route handler is a JavaScript problem. A second parser would not fix a call-chain that still draws helpers. Language reach is Build 09.

## What changed

### 1. Milestone map (deterministic)

`journey.service.ts` now draws a point only for a click or page, a navigation, a server route, or a database write. Helper calls are dropped. `handleSubmit` is shown as **Submit**. If two flows would share a name, the first step's sentence is used so the sidebar stays distinct. At most five flows are returned, and a one-step leftover is not shown.

### 2. Entry budgets

`workflow.service.ts` builds user actions and pages before exported helpers, with a per-type budget, so a pile of utilities cannot occupy every slot. Journeys are then ordered by `rankingScore`, which adds weight when a path crosses a screen, a server call, and a save.

### 3. The map

The right sidebar is **Core flows**, with the plain path under each name. Clicking a point opens the animated card: a short description, the sentence "this comes after … / next the flow goes to …", Comes from / Goes to, and the whole flow. File paths are not on the card until **View code**.

### 4. Grok for wording only

Defaults are `https://api.x.ai/v1` and `grok-4.7`. `reasoning_effort` is sent only to Groq. Structure is still validated; a missing or rejected key keeps the deterministic sentences. A grok.com Plus login is not an API key — the key is created at [console.x.ai](https://console.x.ai).

### 5. Analysis time

- ZIP entries under `node_modules` and other ignored folders are not extracted.
- The TypeScript program does not open dependency declaration files (only the repo and TypeScript's own lib).
- Minified bundles and files over 800 KB are not parsed.
- The worker logs how many source files it is about to parse.

The API and the worker are still two local processes. Vercel cannot run the worker. Where to host it is Build 09.

## Files

- `backend/src/services/workflow/journey.service.ts`, `workflow.service.ts`, `ranking.service.ts`, `route-table.ts`, `journey-presentation.service.ts`
- `backend/src/parser/symbol.resolver.ts`, `services/ingestion.service.ts`, `services/repository.service.ts`, `utils/ignore.utils.ts`, `worker.ts`, `config/env.ts`, `services/analysis/llm.client.ts`
- `frontend/src/components/CoremationView.tsx`, `frontend/src/coreFlow.ts`
- `backend/.env.example`

## Not in this build

- Tree-sitter for Python or SQL.
- A public host for the worker.
- Inventing a step the source does not show.

**Previous:** [`./build-8.3-coremation-accurate-workflows.md`](./build-8.3-coremation-accurate-workflows.md).
**Next (open):** [`./build-10-language-reach-and-worker-host.md`](./build-10-language-reach-and-worker-host.md).
