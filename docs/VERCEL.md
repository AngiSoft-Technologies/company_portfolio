# Vercel deployment

Vercel is the sole application hosting and deployment platform for the AngiSoft
web frontend, internal admin, and API. The three applications are separate
Vercel projects connected to this repository.

## Projects and domains

| Vercel project | Repository root directory | Purpose | Production domain |
| --- | --- | --- | --- |
| `angisoft-web` | `frontend/web` | Public marketing, sales, portfolio, products, and client experiences, including the client portal and bookings | `angisoft.co.ke` / `www.angisoft.co.ke` |
| `angisoft-admin` | `frontend/admin` | Internal staff and executive command center; sign-in at `/login`, dashboard at `/` | `admin.angisoft.co.ke` |
| `angisoft-api` | `backend` | Express API, Socket.IO endpoint, scheduled agent sweep, and worker daemon | `api.angisoft.co.ke` |

The admin project is a separate deployment from the public website. Do not point
`admin.angisoft.co.ke` at `angisoft-web`, or send public website traffic to
`angisoft-admin`.

The Vercel CLI inspection on 2026-12-02 confirmed `www.angisoft.co.ke` and
`angisoft.co.ke` on the web project, `admin.angisoft.co.ke` on the admin
project, and `api.angisoft.co.ke` on the API project. The web and admin
production deployments were rebuilt from commit `bd3662f` with the corrected
root `.vercelignore`; `www.angisoft.co.ke` returns HTTP 200, the apex redirects
to `www`, and admin `/` returns HTTP 200.

The API production deployment is Ready and owns `api.angisoft.co.ke`. Its
`/health` endpoint returns HTTP 200 with Neon connected. A production
authenticated check for `sangera@angisoft.co.ke` returned `SUPER_ADMIN`;
`/v1/staff-dashboard/effective-access` and
`/v1/admin/dashboard/executive?range=30d` returned HTTP 200 with no degraded
sources. The real 30-day KPIs are currently zero (revenue, new clients, leads,
pipeline, and active projects); the response includes 30 revenue buckets and 2
attention groups. Migrations `20261123050000_add_assignment_scope_models` and
`20261123060000_phase2_delivery_slices` are applied, with all 22 expected
tables verified. The 15-minute agent schedule is registered and active, but
recent invocations fail because the configured Redis hostname
`fly-company-portfolio-redis.upstash.io` does not resolve; worker and realtime
verification remains blocked until a reachable Redis endpoint is configured.

The Vercel projects are linked to the `AngiSoft-Technologies/company_portfolio`
GitHub repository. Merges to `main` trigger their Vercel Git deployments. The
repository-level quality gate runs independently in GitHub Actions; configure
it as a required deployment check in Vercel if deployments must wait for CI.

The web and admin projects use their own `vercel.json` files for API/upload
rewrites, SPA routing, and security headers. Keep `VITE_API_BASE_URL` unset in
production so browser requests use the same-origin `/v1/*` route and the
refresh-cookie flow remains intact. `backend/vercel.json` owns the API
functions, cron schedule, daemon, routes, and headers.

## Local project linking

Use Vercel CLI from each application directory to link it to the matching
existing project:

```sh
cd frontend/web
vercel link --project angisoft-web
```

```sh
cd frontend/admin
vercel link --project angisoft-admin
```

```sh
cd backend
vercel link --project angisoft-api
```

The `.vercel` directories and local environment files are ignored by Git. Do
not commit Vercel tokens or pulled environment values.

## CI and deployment checks

- `.github/workflows/quality-gate.yml` scans secrets, lints, typechecks, tests,
  builds, and checks bundle budgets on pushes and pull requests to `main`.
- `.github/workflows/vercel-deploy.yml` provides the gated manual preview and
  production flow for the API project.
- The quality workflow is independent from Vercel Git deployment triggers;
  configure GitHub checks as required in the Vercel projects if deployments
  must wait for CI.
- Frontend and API Vercel deployments must be checked separately. A successful
  frontend deployment does not prove that the API, cron, Socket.IO, or daemon
  deployment is healthy.
- Verify the production aliases and JSON health routes after deployment:
  `https://api.angisoft.co.ke/health`,
  `https://www.angisoft.co.ke/v1/health`, and
  `https://admin.angisoft.co.ke/v1/health`.

See `docs/PRODUCTION_READINESS.md` for the live release gates and outstanding
verification.
