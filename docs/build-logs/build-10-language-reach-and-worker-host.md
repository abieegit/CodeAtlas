# Build Log — Build 10 — language reach and a hosted worker

| Field | Value |
| --- | --- |
| Unique file name | `build-10-language-reach-and-worker-host.md` |
| Build | 10 |
| Status | **Open** |
| Date opened | 2026-12-05 |
| Scope | Not started. Next requirement after Build 8.4 closed the Coremation series. |

Build 9.1 is already in git (`feat(build-9.1): add public website and plan selection flow`). This log does not reopen that work. Build 10 is the next engineering requirement.

## Requirement

Two things were deliberately left out of Build 8.4 so the interim map would not grow a second parser or a new host on the same day:

1. **Language reach.** TypeScript, JavaScript, and TSX/JSX already cover the user flows Coremation draws today. Python and SQL (a FastAPI route, a Prisma/SQL write that is not a JS call) are the next extractor, behind the same milestone rules. Tree-sitter is the planned parser so the journey engine does not get rewritten per language.
2. **Where the worker runs.** The site on Vercel only serves the frontend. Analysis runs in the Node worker, which must stay up for the whole parse. Vercel serverless will time out. Supabase and R2 are already the accounts and the ZIP store; they are not the CPU.

## Hosting decision (for the interim, and for Build 10)

Keep the frontend on Vercel. For the interim demo, run the API and the worker on the laptop with one command from `backend/`: `npm run dev:all`. That starts the API and the worker as two processes. Demo on localhost unless a tunnel is already pointed at the API.

Do not move the worker onto Vercel. When Build 10 hosts it, use one always-on free or cheap Node process (a small VPS, or a free tier that does not sleep during a multi-minute job). The worker, Neo4j, Supabase, and R2 must all be reachable from that process. A host that sleeps after 15 minutes will look exactly like the slow analysis Build 8.4 started to fix.

## Done when

- A Python route plus a SQL write can appear as milestone steps in an existing journey, without a new visual language.
- One documented command runs the worker somewhere other than the laptop, and a 30 MB ZIP finishes without a second machine in the loop.
