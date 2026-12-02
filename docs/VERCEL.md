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
production deployment builds created from commit `134494e` had no output
because the root `.vercelignore` excluded `frontend/` and `packages/`. That
ignore rule is corrected; the current production web and admin deployments
were rebuilt with the monorepo files available. The site root redirects to
`www`, which returns HTTP 200; admin `/` and `/login` return HTTP 200.

The API production deployment is Ready and owns `api.angisoft.co.ke`. Its
`/health` endpoint passed five consecutive checks with the Neon database
connected, and `/v1/products` returns four records both directly and through
the web same-origin proxy. The executive dashboard endpoint correctly rejects
unauthenticated requests with HTTP 401; its real authenticated payload remains
unverified because the login requires MFA and no authenticated session was
available. The deployed daemon logs DNS failures for the configured Upstash
Redis hostname, so worker and realtime verification remains open. The agent
sweep is temporarily scheduled every 15 minutes for the Vercel Hobby plan.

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
