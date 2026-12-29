# Build Log — Build v2.0 — Coremation flow rebuild

| Field | Value |
| --- | --- |
| Unique file name | `build-v2.0-flow-rebuild.md` |
| Build | v2.0 |
| Status | **Paused before Step 5** (Steps 2–4 done; hold-out not scored) |
| Date | 2026-12-19 |
| Branch | `build-v2.0` |
| Baseline tag | `v1-baseline` on `e900b30` |
| Scope | Steps 0–4. Thresholds locked. Step 5 scoring has not started. |

## Step 0 — Freeze and hermetic tests

Done.

- Tag `v1-baseline` points at `e900b30`. Work is on branch `build-v2.0`. Uncommitted V1 edits that were already in the working tree came along with the branch. They are not part of the tag.
- `chatComplete` throws `LlmDisabled` when `LLM_DISABLED=true`, before it reads the key or calls `fetch`.
- Journey wording, workflow explain, the report, and function summaries keep deterministic text when that error is thrown. Report and summary fallbacks apply only to `LlmDisabled`, not to a bad model response.
- Vitest setup (`backend/src/__tests__/setup.ts`) forces `LLM_DISABLED=true`. Suites that stub `fetch` turn it off for that file only: `analysis.services.test.ts`, `analysis.api.test.ts`, and the refine block in `workflow.api.test.ts`.
- `journey.api.test.ts` mocks `presentJourneysBatch` and `presentJourney`, so the list route cannot call the network.

Tests with `backend/.env` present:

- Backend: 29 files, 207 passed, 1 skipped.
- Frontend: 19 files, 129 passed.

## Step 1 — Gold harness and offline baseline

Harness is in. The score is not, because `gold/mern-best.json` does not exist and this step must not invent it.

Added:

- `backend/src/gold/gold.schema.ts` — zod gold file.
- `backend/src/gold/score-gold.ts` — `scoreGold`. A step matches when the normalised path and the symbol are equal. Matching is greedy and one-to-one. Order accuracy is the LCS of the matched step ids divided by the gold step count. A gold workflow whose entry file+symbol (or route) is absent scores 0.
- `npm run analyze:local -- <folderOrZip> --out=out/<name>` — in-memory graph only. The ZIP is extracted and the extraction directory is deleted. Neo4j is not written. On Windows, npm drops a bare `--out` flag, so `--out=out/<name>` or a second positional is accepted.
- `npm run gold:candidates -- <name>` — writes `gold/<name>.candidates.md` only.
- `npm run score -- <name>` — exits 2 when the gold file is missing.

`scoreGold` tests: perfect, partial, wrong order, extras, missing flow = 0, evidence failure, one-to-one. They passed inside the full backend run above.

Offline run of the **current** engine (not the new flow engine; that is Step 3):

| Field | Value |
| --- | --- |
| Archive | `REPOs/MERN-BEST-TESTCASE 7[best].zip` |
| Extracted root | `proshop-v2-main` |
| Output | `out/mern-best/analysis.json` (gitignored) |
| Candidates | `gold/mern-best.candidates.md` |
| Files parsed | 64 |
| Nodes | 169 (62 files, 91 functions, 15 directories, 1 repository) |
| Relationships | 283 |
| Workflows | 13 |
| Journeys | 5 |
| Time | 1201 ms |

Two files were skipped by the existing parser, which is unchanged: `frontend/src/App.js` and `frontend/src/index.js` (JSX in a `.js` file). The five journeys the current engine would show are all two stages: Product flow, Submit Handler, Checkout flow (opens login), Order flow, Cart flow.

The saved brief still has no Step 1b section. The checkpoint format below is the spec given in chat. The old step schema remains available when a gold file has `entry` and `steps`.

## Step 1b — Checkpoint gold and V1 baseline

Done. The engine was not changed. `projectWorkflows` now keeps route labels, database models, and navigation targets. A flow is Main when the current journey list includes it.

`npm run score -- mern-best` against `gold/mern-best.json`, after re-projecting the same engine output (64 files, 169 nodes, 13 workflows, 5 journeys, 3017 ms):

| Metric | Score |
| --- | --- |
| Flow recall | 0.000 (0/3) |
| Checkpoint recall | 0.300 (3/10) |
| Main-flow precision | 0.000 (0/5) |

| Gold flow | Hits | Why it missed |
| --- | --- | --- |
| user-login | 1/3 | The `submitHandler` flow stays in `LoginScreen.jsx` and never records `POST /api/users/auth` or a User database step. |
| user-place-order | 2/4 | Start and navigation to `/order/:id` are present; `POST /api/orders` and an Order database step are not. |
| user-view-products | 0/3 | No produced flow starts in `HomeScreen.jsx`. |

The five Main flows are the journeys the current UI lists (product edit, user edit, cart checkout, payment, add to cart). None of them is a gold flow.

Backend tests after this step: 29 files, 212 passed, 1 skipped.

## Locked decision thresholds

Locked on 2026-12-17, before any further scoring. Do not change these numbers or the gold files after this point.

GO requires all of the following on the hold-out repository:

- flow recall >= 70%
- checkpoint recall >= 80%
- Main-flow precision >= 80%
- evidence failures = 0

V1 baseline, for reference only: flow recall 0%, checkpoint recall 30%, Main-flow precision 0%.

## Step 2 — Tier 1 evidence

Done. Backend tests: 31 files, 221 passed, 1 skipped.

JSX in `.js` is parsed, with a second parse without the JSX plugin when the file is plain JavaScript. Express `router.route().get().post()` keeps ordered middleware and unwraps `asyncHandler` / `catchAsync` / `wrap`. Tier 1 HTTP, React Router, RTK Query, React Query, Prisma, and package calls are extracted in `tier1.extractor.ts` and merged into file evidence. Patterns are listed in `docs/framework-support.md`. `generality.test.ts` rejects `proshop`, `LoginScreen`, and `PlaceOrder` in non-test source.

## Step 3 — flow engine

Done. `buildFlows` in `backend/src/services/flows/build-flows.ts` replaces the journey list for local analysis. A flow is kept when it reaches a matched HTTP link, a database operation, an external call, navigation to a known page, or a recorded gap. State-only roots are counted as hidden noise. The same page and outcome merge into one flow. `analyze:local` now writes engine `v2-flows`. Engine tests: 4 passed. Full backend suite re-run after Step 4.

## Step 4 — store and API

Done. Migration `backend/supabase/migrations/0003_build_v2_flows.sql` adds `flow_results`, `repositories.summary`, and job stage fields. The worker traces flows after the graph is stored. A tracing failure still completes the job and records the reason in `stage_detail`. `GET /api/flows`, `GET /api/flows/:flowId`, `GET /api/entities/:entityId/relations`, and `GET /api/repositories/:repositoryId/summary` use the shared ownership check. `/api/journeys` and `/api/workflows` are no longer mounted. The old service files stay until Step 12.

Backend suite after Step 4: 33 files, 221 passed, 1 skipped.

A later pass fixed three linking gaps found on the MERN sample: wrapped controller functions are entities, RTK Query URLs fold imported constants and mutation triggers are linked across files, and route mounts are applied before matching. `save` on a document created with `new Model()` is recorded. Local analysis of the MERN sample then listed 31 flows and hid 1 noise root. Evidence failures: 0.

## Step 5, part 1 — repo B candidates

Repo B is `REPOs/repo-B electronic shop.zip`. `analyze:local` wrote `out/electronic-shop/analysis.json`. `gold:candidates -- electronic-shop` wrote `gold/electronic-shop.candidates.md`. No gold JSON was created. Repo C was not opened. The engine was not changed.

| Field | Value |
| --- | --- |
| Files | 181 |
| Flows | 18 |
| Detected stack | Next.js, React, NextAuth, Prisma, Zustand, and a separate Express server using Prisma and MySQL |
| Candidates | `gold/electronic-shop.candidates.md` |

## Step 5, part 2 — scores

Thresholds were not changed. See `docs/build-logs/build-v2.0-results.md`.

MERN new engine: flow recall 1.000, checkpoint recall 1.000, main precision 0.143, evidence failures 0. Rescore was identical. Verdict: not GO, because main precision is below 80%.

Electronic shop gold flows were all removed because their start files do not exist. Verdict: not GO.

No hold-out. Repo C was not opened.

## Step 6 — progress

The worker records `downloading`, `extracting`, `parsing`, `building_graph`, `tracing_flows`, and `completed` in `stage_log`, reports `Parsing N of M files`, and refreshes `locked_at` on every progress write. No new migration.

## Step 7 — light theme

`frontend/src/theme/tokens.css` is the colour source. `npm run check:contrast` checks the token pairs. Graph labels use ink text with a white halo.

## Owner amendment — precision

Repo B and repo C are live-test only. `gold/electronic-shop.json` and `gold/electronic-shop.candidates.md` were deleted. No other gold file was created.

Main-flow precision is redefined as the share of listed Main flows that reach a real outcome (HTTP, database, external, or page navigation) and pass the title lint. The gold-based precision is unreachable with a partial gold file. This records a defective metric. The locked recall thresholds are unchanged.

On the stored MERN analysis, 21 of 21 Main flows meet the amended definition, so the amended precision is 1.000. The earlier gold-based figure remains 0.143.

## Step 8 — Coremation

The Coremation tab shows the hero, the extraction timeline, the grouped flow list, and a five-lane canvas. The Knowledge Graph and Report tabs are unchanged. Steps 9 to 12 were not started.

## Close

This build stops here. Canvas arrows stay labelled and animated, page and service nodes expand to their file and symbol, and a repository with no flow above the main threshold keeps one outcome flow as a Main flow. The stored electronic-shop analysis now lists `User sign up flow` as its Main flow. The MERN sample still lists 21 Main flows.

Python, LLM rewording, and change-impact analysis are not in this build.

**Previous:** [`./build-8.4-coremation-milestone-flows.md`](./build-8.4-coremation-milestone-flows.md).
