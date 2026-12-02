# AngiSoft Technologies — Official Website

> **🛠 OPERATIONAL** — Current monorepo reference; release gates remain in `docs/PRODUCTION_READINESS.md`.<br>
> **Canonical plan:** `docs/ANGISOFT_DIGITAL_HQ_PLAN.md`

Full-stack corporate website and admin platform for [AngiSoft Technologies](https://angisoft.co.ke), a Kenyan software company delivering custom development, data analysis, and digital services.

## Architecture (Current Monorepo)

```
robust-portfolio/
├── frontend/web/      angisoft-web — React 19 + Vite 8.3.8 (`@vitejs/plugin-react` 6.3.0) + TS + Tailwind 4 (Vercel)
├── frontend/admin/    angisoft-admin — React 19 + Vite 8.3.8 (`@vitejs/plugin-react` 6.3.0) + TS + Tailwind 4 (Vercel)
├── backend/           Express + TypeScript + Prisma 8 (Vercel serverless; Fly.io fallback)
│   └── src/modules/   15 domain modules + shared/
├── packages/          10 shared TS libs (@angisoft/ui, api-client, auth, realtime, offline, ai, config, i18n, types, utils)
├── infrastructure/    docker/Dockerfile
├── docs/              Architecture & testing guides (canonical: ANGISOFT_DIGITAL_HQ_PLAN.md)
└── .github/           CI workflows, issue & PR templates
```

| Layer | Stack | Hosting |
|-------|-------|---------|
| Public website + client portal | React 19, Vite 8.3.8, Tailwind CSS 4 | Vercel project `angisoft-web` (`angisoft.co.ke`, `www.angisoft.co.ke`) |
| Internal admin | React 19, Vite 8.3.8, Tailwind CSS 4 | Separate Vercel project `angisoft-admin` (`admin.angisoft.co.ke`) |
| Backend API | Express, TypeScript, Prisma 8 ORM, Neon PostgreSQL | Vercel project `angisoft-api` (`api.angisoft.co.ke`) |
| Storage | Tigris (S3-compatible) `angisoft-official` bucket (`company-portfolio/` prefix) | `cdn1.angisoft.co.ke` |
| Payments | Stripe, PayPal, PayHero/Daraja and Paystack integrations (live credentials/provisioning pending) | — |
| AI | Neon AI Gateway (OpenAI, Anthropic, Gemini, etc.) | — |
| Email | Zoho Mail SMTP | — |
| Queue/Cache | BullMQ + Upstash Redis | — |
| Realtime | Socket.IO + Redis adapter | — |

> **Deployment:** all three applications have distinct Vercel projects and their production domains are assigned. On 2026-12-02 the public site and admin returned HTTP 200, and the API passed five consecutive database health checks. The current API daemon still reports Redis DNS failures; the authenticated executive dashboard and realtime/worker flows need further verification. See `docs/VERCEL.md` and `docs/PRODUCTION_READINESS.md`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, coding conventions, and PR guidelines.

## License

[MIT](LICENSE) — AngiSoft Technologies, 2026.
