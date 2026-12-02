# ADR 0001 — Authoritative backend deployment target

- **Status:** ACCEPTED — **Vercel-only** (board decision D2, 2026-11-29)
- **Date:** 2026-11-29
- **Deciders:** Board (D2), Release Captain (recommendation was Fly-only; board chose Vercel-only)

## Decision

The authoritative backend deployment target is **Vercel**. The Express app is served by the committed serverless entry `backend/vercel-entry.ts`, bundled by `npm run build:vercel` into `backend/api/index.mjs`, with `backend/vercel.json` routing all requests to `/api`.

The Fly.io configuration (`backend/fly.toml`) is retained as a **rollback/fallback path only** and is no longer the authoritative production target. Do not deploy new work to Fly unless the board reverses this decision.

## Context

Operational documentation described one backend on Fly.io (`company-portfolio`, `primary_region = lhr`, `min_machines_running = 1`) with Vercel frontends proxying `/v1/*`.

On 2026-11-26/27 a Vercel backend path was committed: `backend/vercel.json`, `backend/vercel-entry.ts`, `backend/package.json:27` (`build:vercel`) and the checked-in esbuild bundle `backend/api/index.mjs`. `frontend/web/vercel.json` and `frontend/admin/vercel.json` also exist.

**Material difference (as found 2026-11-29):** `backend/vercel-entry.ts` originally stated that the agent scheduler, workers and Socket.IO are **not** started in the Vercel runtime. D5 closes that gap by running them outside the request function: a dedicated Socket.IO function (`api/socket-io.mjs`), a temporary 15-minute schedule (`api/cron/agent-sweep.mjs`) and an always-on Vercel Daemon (`src/vercelDaemon.ts`). The API entry still deliberately avoids importing `src/index.ts`. G10 requires a green **deployed** sweep and realtime smoke before this is considered complete.

## Consequences — required follow-up work

| ID | Consequence | Required action | Status |
|---|---|---|---|
| C1 | Frontend `/v1/*` and `/uploads/*` rewrites in `frontend/{web,admin}/vercel.json` point at `api.angisoft.co.ke` | **D4 accepted: keep the custom domain.** Config needs no change; API domain must be added to the Vercel project and DNS must be verified (external) | DONE — `api.angisoft.co.ke` is assigned to the Ready Vercel production deployment; database health and public data proxy verified |
| C2 | Agent scheduler, workers and Socket.IO do not start on Vercel | **D5 accepted: re-platform before Tuesday.** No exclusion permitted; G10 is a hard gate. Code complete: schedule + daemon + Socket.IO function + Redis event bus; local cross-process proof green | IN PROGRESS — deployed proof outstanding |
| C3 | Frontends and API are separate Vercel projects; Git integration deploys from `main` | `.github/workflows/quality-gate.yml` verifies source; `.github/workflows/vercel-deploy.yml` provides gated manual API preview/production deployments | Production projects verified; corrected root ignore rule must be committed so subsequent Git deployments retain workspace inputs |
| C4 | Operational docs describe Fly as authoritative | `AGENTS.md`, `README.md`, `docs/ARCHITECTURE.md`, `docs/VERCEL.md`, `docs/PRODUCTION_READINESS.md` identify Vercel as the host and record the API cutover gate | Updated; worker Redis and authenticated dashboard checks remain |
| C5 | Multer upload destination must be `/tmp` on Vercel (read-only fs) | Already handled: `process.env.VERCEL ? '/tmp/uploads/' : 'uploads/'` in the bundle and source branches | Done in code |
| C6 | Cold starts / function duration limits for long agent runs | Measure; if needed move long runs to a durable queue or scheduled function | To do, post-release |

## Exclusions for Production Candidate 1.0

The board rejected an AI Workforce/realtime exclusion (D5). Therefore Candidate 1.0 includes the re-platformed scheduler, workers and realtime transport, or it does not ship. The signed exclusions register (G7) covers only items already agreed: live payments, provider integrations, Meta/TikTok automation, HR tables, live-money E2E, Lighthouse budget and exploit-validated security sign-off.

## Decision record

- Proposed: 2026-11-29, recommendation Fly-only.
- Accepted: 2026-11-29, board instruction "Vercel-only".
- Supersedes: the earlier Fly.io-only hosting description in `AGENTS.md`, `README.md` and `docs/ARCHITECTURE.md`.
