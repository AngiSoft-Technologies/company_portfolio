# AngiSoft Technologies — Production Architecture

> **📜 HISTORICAL** — This document contains earlier architecture proposals. The current hosting map is three separate Vercel projects: `angisoft-web` (public site + client portal), `angisoft-admin` (internal admin), and `angisoft-api` (backend). The API's production deployment and custom-domain cutover still require verification.<br>
> See `VERCEL.md`, `backend/vercel.json`, `frontend/web/vercel.json`, `frontend/admin/vercel.json`, and `AGENTS.md` §Deployment.<br>
> Canonical plan: `ANGISOFT_DIGITAL_HQ_PLAN.md` §3 (Target Architecture).

This document describes the proposed production architecture for the AngiSoft Technologies web platform, including component choices, data model summary, sequence diagrams for core flows (Invite and Booking+Payment), security and operational considerations, and deployment recommendations.

## Goals
- Production-ready, secure, and maintainable platform.
- Relational DB (Postgres) with Prisma ORM for type-safe data access and migrations.
- Scalable infrastructure: Cloudflare (frontend), Postgres (managed), object storage (Cloudflare R2 or S3), Redis for queues, Stripe/PayPal/M-Pesa for payments.
- Full admin CMS control: no static content; all public pages managed from admin.

---

## Component overview
- Frontend: React + Vite (existing). Deploy to Cloudflare Pages/CDN.
- Backend: Node.js + Express + TypeScript, Prisma ORM, hosted on a managed Node host (Render, Fly.io, or container on cloud provider). Containerized Dockerfile included.
- Database: PostgreSQL (managed: Supabase, Neon, AWS RDS) with Prisma migrations.
- File storage: Cloudflare R2 (recommended if using Cloudflare Pages) or AWS S3.
- Email: Zoho Mail SMTP (smtp.zoho.com:465) via nodemailer for transactional emails (invites, booking updates, receipts, newsletters).
- Payments: Stripe (primary for card payments), PayPal (optional), M-Pesa via Daraja or certified aggregator.
- Queue/Background: Redis + BullMQ for async jobs (email, webhook handling, file processing).
- Observability: Sentry for errors, Prometheus/Grafana or hosted metrics for monitoring, centralized logs (structured JSON) to Datadog/Logflare.
- CI/CD: GitHub Actions — run lint/test/build, run prisma migrations, deploy to staging/prod.

---

## Core sequence diagrams

### Invite flow (overview)

Mermaid sequence diagram (paste into mermaid viewer):

```mermaid
sequenceDiagram
  participant Admin
  participant Backend
  participant Email
  Admin->>Backend: POST /v1/invite {email, role, name}
  Backend->>DB: INSERT employee (inviteToken, expiry)
  Backend->>Email: send invite link (with token)
  Email->>User: Deliver invite
  User->>Frontend: open invite link (token)
  Frontend->>Backend: POST /v1/invite/accept {token, password}
  Backend->>DB: set passwordHash, acceptedAt, clear token
  Backend->>Email: confirmation email
```

### Booking + payment flow (overview)

```mermaid
sequenceDiagram
  participant Client
  participant Frontend
  participant Backend
  participant DB
  participant Storage
  participant Payment
  participant Email

  Client->>Frontend: fill booking form (+ files)
  Frontend->>Backend: POST /v1/bookings (multipart)
  Backend->>DB: create Client if new
  Backend->>Storage: store uploaded files (R2/S3)
  Backend->>DB: create Booking, File records
  Backend->>Email: notify admin
  Admin->>Backend: POST /v1/bookings/:id/review {accept}
  Backend->>DB: booking.status = ACCEPTED
  Backend->>Email: send client link to accept terms + pay
  Client->>Frontend: click pay link
  Frontend->>Backend: POST /v1/payments/create {bookingId, amount, provider}
  Backend->>Payment: create Checkout Session (Stripe) or provide PayPal/M-Pesa instructions
  Payment->>Client: redirect to Stripe Checkout
  Payment->>Backend(webhook): notify payment success
  Backend->>DB: create Payment record, update Booking.depositPaidAt, status=DEPOSIT_PAID
  Backend->>Email: send payment receipt
```

---

## Data model summary
- Employees: invites, roles, profile, credentials.
- Clients: contact info and relations to bookings.
- Bookings: structured details (Json for flexible fields), state machine status, associated files and payments.
- Payments: provider, providerId, amount, status, metadata.
- Services, Projects, BlogPosts: content managed by admin.
- Files: metadata stored in DB, objects in R2/S3.
- Settings & Site content: key/value store for CMS-like content.

The repository already contains a draft Prisma schema at `backend/prisma/schema.prisma`. This schema is intentionally normalized and uses UUIDs as primary keys.

---

## Security & compliance
- Always use HTTPS (Cloudflare + origin TLS).
- Secrets in environment variables; use platform secret management.
- Validate and sanitize all inputs; use parameterized queries (Prisma prevents injection by default).
- Passwords hashed with bcrypt or argon2.
- Payment flows use Stripe Checkout to reduce PCI scope.
- Webhook security: verify provider signatures; process webhooks idempotently.
- Rate limiting on public endpoints (booking forms) and login attempts.
- Implement RBAC for admin endpoints and audit logs for sensitive actions.

---

## Deployment recommendations
- Host frontend on Cloudflare Pages with custom domain `angisoft-technologies.com` and Cloudflare WAF enabled.
- Host backend on a managed Node host (Render, Fly, or container on AWS/GCP) with autoscaling.
- Use managed Postgres (Supabase/Neon/RDS) with automated daily backups and PITR.
- Use Cloudflare R2 for file storage (or S3 with CloudFront if preferred).
- Configure CI to run migrations (`npx prisma migrate deploy`) during deploy with a migration-safe strategy.

---

## Operational suggestions
- Use Redis + BullMQ for background jobs and retry logic.
- Centralize logs (structured JSON) and errors (Sentry) with alerting.
- Monitor payment failures and reconciliation mismatches.
- Periodic backups and restore drills.

---

## Next steps (short-term)
1. Finalize Prisma schema and run local migrations.
2. Implement invite & auth fully (email provider + JWT + RBAC).
3. Implement booking submission and admin review endpoints.
4. Integrate Stripe Checkout for deposits and webhook handlers.
5. Build admin UI for CMS and employee management.

---

## How to run locally (developer)

Backend config lives in the runtime file `backend/.env` (gitignored — there is intentionally no `.env.example` template). Set `DATABASE_URL` and all secrets there.

```bash
cd backend
npm install
npx prisma generate
npx prisma migrate dev --name init
npm run dev
```

---

If you'd like, I can now: generate ER diagrams from the Prisma schema, implement the invite & auth endpoints with email sending, or produce the Mongo->Postgres ETL script. Which should I do next?
