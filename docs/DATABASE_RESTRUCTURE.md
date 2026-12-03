# AngiSoft HQ database restructure

Status (2026-12-04): **the full restructure was rehearsed end-to-end on a fresh production clone. All 15 migrations applied cleanly, all 148 live tables and their rows were preserved, the database now exposes all 245 contract models across 24 namespaces with zero missing, the resulting schema matches the validation branch object-for-object, and read/write/rollback smoke checks pass through the application's Prisma 8 client. Production remains unchanged. Production migration and deployed API cutover are pending explicit approval.**

This document is the execution ledger for moving the current Prisma 8 database contract and backend together. It is not permission to drop or replace existing production tables. Existing IDs, records, provider receipts, and financial postings must survive each migration.

## Baseline and hard constraints

- The authoritative source is `backend/src/prisma/contract.prisma`; regenerate `contract.json` and `contract.d.ts` from it. `backend/prisma/schema.prisma` is an older, incomplete representation and must not be used to design new migrations.
- The current emitted target contract contains **245 table models** including `_prisma_migrations`: **244 application models** across 23 namespaces plus the Prisma migration table in `public`. The ownership crosswalk matches all 245 emitted model roots with no missing, unexpected, or misowned model. Production itself remains at the 147-table baseline described in `docs/database/live-catalog-baseline.md`; no production migration has been applied as part of this restructure work.
- Native enums move alongside their owning tables. `AuditLog.actorRole` is converted from the shared role enum to text so the security audit schema does not depend on an identity-owned enum.
- Direct `pg` and Neon HTTP-driver connections from this workspace time out on outbound connections, but the Neon CLI is authenticated and its read-only `inspect db` query path reaches the active production endpoint. This was used to query the live PostgreSQL catalogs; it is incorrect to describe the database itself as unreachable. The standard `backend/scripts/inventory-database-catalog.mjs` still uses `pg` and must be adapted to this environment's supported Neon CLI connection path before it can reproduce the complete capture unattended.
- Provider API calls stay in backend services. PostgreSQL stores normalized business state, provider-specific receipts, idempotency, and processing state.
- Do not combine Zoho mail, WhatsApp, Meta, and Telegram into one inbox schema or one provider message table. Shared identity/blob primitives are allowed where they do not erase provider ownership.
- JSONB is reserved for genuinely provider-defined payloads, evolving API responses, and user-authored flexible content. Core lifecycle state, identifiers, amounts, recipients, template variables, and status transitions are relational.
- JSONL is only a versioned template-package import/export format. It is not an archive or a database storage strategy.
- Confidential email attachments, contracts, NDAs, invoices, and finance evidence require private object storage. The existing public Tigris/CDN bucket is not valid for these objects. Generated-document rendering now fails closed unless `S3_PRIVATE_BUCKET` and S3 credentials are configured; it writes encrypted private HTML and records its BlobObject/checksum. A dedicated private Tigris bucket (`angisoft-confidential`) has been created, explicitly set private, and `S3_PRIVATE_BUCKET` added to the backend Vercel production/preview environments and local ignored `.env`.

## Target ownership map

| PostgreSQL schema | Owns | Important relations kept explicit |
| --- | --- | --- |
| `core` | Client identity, contacts shared across business workflows, company configuration | Client and contact IDs referenced by CRM, projects, and finance |
| `identity` | Employee/user identity row, credentials, MFA, role/permission assignments, access tokens, verified employee email identities | Authentication and authorization; employee operational records remain in `people` |
| `crm` | Leads, opportunities, quotes, quote items, invoices, invoice items, sales orders, credits, renewals, inquiries, support, surveys | Client, booking, project, payment, and document foreign keys |
| `projects` | Portfolio projects, client projects, milestones, deliverables, comments, activities, risks, change requests, sign-offs, capacity/templates | CRM client/booking and people assignments |
| `people` | Departments, positions, attendance, leave, payroll, recruiting, offers, employee contracts, reviews, goals, training, offboarding | `identity` employee IDs and CRM/project assignments |
| `communications_zoho` | Zoho organizations/mailboxes, IMAP/POP/Zoho Mail sync state, folders, messages, recipients, MIME parts, attachments, drafts, send-as identities, sync cursors, Zoho events | Private blob metadata, identity actor references; Zoho message/thread IDs unique per mailbox |
| `communications_whatsapp` | WhatsApp Business accounts/phone numbers, approved templates/revisions, outbound/inbound messages, media, delivery/read receipts, webhook events, opt-in evidence | Dedicated WABA/phone identifiers and provider message IDs |
| `communications_meta` | Facebook Pages, Instagram professional accounts, assets, posts, publishing jobs, comments, insights, metrics snapshots, Graph events | Page/IG account IDs and publishing/insight object IDs |
| `communications_telegram` | Bot connections, chats, users, messages, files, update receipts | Telegram bot/chat/update identifiers |
| `communications` | Only provider-neutral routing policy and shared contact identity if needed; no shared message/conversation table | FKs to provider-owned records are optional and explicit |
| `finance` | Chart of accounts, ledger, reconciliation, tax rates, A/R and A/P, approvals, finance audit, canonical payment reference | Provider-specific transaction IDs link to canonical posted ledger records |
| `finance_paypal` | Orders, authorizations, captures, refunds, payouts, disputes, status checks, webhook receipts | PayPal IDs, request/response status history, idempotency keys |
| `finance_payhero` | Collections, mobile/bank payouts, wallet, top-ups, callbacks, status checks | PayHero transaction/reference IDs and signed callback receipts |
| `finance_daraja` | C2B registrations/receipts, STK requests/callbacks, B2C, B2B, reversals, status/balance queries, callback receipts | Checkout/request/conversation IDs and Safaricom receipt IDs |
| `documents` | Separate communication, contract, NDA, and invoice template definitions; immutable revisions; variable definitions; render requests and generated-document links | Each generated artifact pins exact template revision and source business record |
| `storage` | Private blob metadata, classification, hash, size, MIME, key/version, retention/legal hold, ownership link | Object key is not public URL; content is stored outside PostgreSQL |
| `analytics` | Reporting views and measured materialized aggregates | Derived only; never authoritative business state |
| `security` | Security event/audit records and privileged-operation evidence | Actor identity and immutable event sequence |
| `system` | Runtime settings, durable job leases, outbox, retry state, scheduler metadata | Work is claimed idempotently; provider execution remains in the backend |

The ownership crosswalk covers every model in the emitted contract. Provider tables remain distinct for Zoho, WhatsApp, Meta, Telegram, PayPal, PayHero, and Daraja. The organization schema models legal entities, units, office/department scopes, and human/AI assignments. The warehouse has dimensions and facts for finance, sales, projects, bookings, communications, workforce, CRM invoices/leads/support, AI runs, Meta insights, web traffic, and security. The backend has separate provider workspace routes and a warehouse read/refresh API. Legacy shared communication models remain for compatibility; their retirement is a later cutover task after every screen and writer is moved.

`contract.prisma` emits successfully. The production-derived Neon validation branch contains all 245 contract entries in their declared schemas, 249 foreign keys, 11 integrity triggers, ten reporting views, one materialized view, and 14 application functions. The branch has 811 indexes across application schemas. Fifteen restructure migration files are recorded in the branch Prisma migration ledger with SHA-256 checksums. Enterprise refresh ran repeatedly and idempotently; the latest full run reported 28,304 source rows read and 21,620 rows inserted/updated across the 15 enterprise fact models in 1.52 seconds, and retained unique finance/content source grains. The payroll fact refresh also ran successfully and recorded an empty-source batch (the branch contains no payslips). These are validation-branch observations, not production measurements. Backend typecheck and Vercel bundle builds pass. No production migration or live provider transaction is claimed here.

## Normalized document and template model

Templates remain distinct by purpose and provider. Each family has a definition row, immutable revision rows, and relational variable definitions. Template bodies are private blob objects or revisioned content objects with checksums; provider-approved content is additionally identified by provider/account/language/external template ID and approval status.

- Communication messages record the exact communication template revision used, when applicable.
- `Contract` records store clauses in `documents.ContractTerm` rows with stable codes, declared value types, ordering, and a template revision reference. Migration `20261202270000` backfills any legacy JSON object terms before removing the JSON column; production-derived branch had zero populated legacy contract-term objects to backfill. NDA, contract, invoice, receipt, and other company document templates each have a family-specific metadata table linked to immutable common revisions. Invoice and contract records pin their selected revision; generated documents pin the exact revision and source record.
- Invoice records reference the invoice template revision and generated artifact used for rendering. Line items, taxes, totals, currency, and payment allocation remain relational.
- Payroll salary components and payslip earnings/deductions are relational `SalaryStructureComponent` and `PayslipLineItem` rows, typed by earning/deduction, code, statutory/taxable flags, order, and exact decimal amount. Migration `20261202300000` validates legacy JSON line shapes before backfill and drops the replaced arrays only after backfill. Payroll API responses retain their existing allowance/deduction arrays while reads, edits, generation, email rendering, and payroll totals use relational records.
- Payroll reporting is loaded independently into `FactPayrollPayslip` (period totals) and `FactPayrollLineItem` (earning/deduction components); `vw_payroll_period_summary` is the reviewed report projection. The separately locked `refresh_payroll_facts()` writes its own `LoadBatch` and is invoked by both manual and 15-minute refresh paths, so payroll failure is visible without corrupting the enterprise refresh batch.
- Template package JSONL has an explicit format version, family, revision metadata, and per-record checksum. Import validates all rows before a transaction inserts definitions/revisions. Export never includes provider credentials or private rendered artifacts.

## Database behavior to add deliberately

- **Functions:** only transaction-critical invariants that need row locks, such as idempotent ledger posting or invoice allocation under concurrent callbacks. Keep provider network calls and orchestration in TypeScript.
- **Triggers:** narrow protections for immutable posted ledger entries and immutable provider-receipt identity. No trigger should silently send messages, call providers, or duplicate backend workflow behavior.
- **Events and jobs:** PostgreSQL has no built-in MySQL-style event scheduler. Provider callbacks are provider-owned receipt/event rows. Internal async work uses a durable outbox/job lease with dedupe key, attempts, next-attempt time, lease expiry, and completion/failure state. `pg_cron` is optional and must only be used after live extension/permission verification; Vercel Cron or a worker can claim jobs.
- **Views:** ordinary views for stable, reviewed reporting projections with definitions checked into SQL migrations.
- **Materialized views:** only after query measurements show a costly aggregate. Each gets a unique index, freshness/refresh history, and an explicit refresh owner/cadence. Initial candidates are daily finance by provider and daily Meta/WhatsApp performance, not a second source of truth.
- **Constraints:** provider-specific uniqueness, callback dedupe, nonnegative amounts, valid currency, state checks, exact provider IDs, and indexes derived from actual list/reconciliation queries.

## Migration and backend execution order

1. **Catalog and model crosswalk.** Capture live PostgreSQL objects and migration ledgers. Produce a per-model owner map and a relation/call-site graph from the contract, SQL, Prisma ORM, and raw SQL. Reconcile all emitted application table models with the live catalog.
2. **Contract validation.** Confirm Prisma 8 syntax for relations among namespaces in one contract; emit in an isolated working copy. Document whether planner supports physical `SET SCHEMA` or requires explicit data-preserving SQL. Never accept a plan that drops/recreates populated tables.
3. **Disposable Neon branch.** Create a branch from the verified production parent and test the exact migration sequence there. Capture before/after row counts, FK/constraint/index inventory, and representative checksums.
4. **Foundation tables.** Add private blob metadata, durable outbox/job leases, template definitions/revisions/variables/rendered artifacts, and provider-specific event/receipt structures. Provider communication and normalized communication-template backfills are authored for Zoho, WhatsApp, Meta, and Telegram. Contract, NDA, invoice, receipt, and general company-document template families use versioned definitions/revisions/variables; rendered HTML and JSONL package artifacts use private blob storage; JSONL export/import validates per-revision checksums and rejects conflicting revisions. Scheduled email drafts enqueue durable, leased outbox jobs with attempt records. Migration `20261202270000` normalizes legacy contract clauses, adds family-specific template metadata, and provides revision references on contracts and invoices. `20261202280000` locks a contract row and rejects term mutation after the contract leaves draft. `20261202290000` normalizes CRM survey questions, selectable options, per-question answers, and selected options. Remaining document work includes an audited reconciliation report, controlled invoice-template selection in the finance workflow, and deciding/implementing PDF rendering.
5. **Provider slices.** Split Zoho, WhatsApp, Meta, and Telegram persistence independently. Split PayPal, PayHero, and Daraja financial transactions independently. For each slice, update contract, migration, backend repository/service, API response types, and admin client contract as one unit.
6. **Schema moves.** Move tightly connected model groups using reviewed `ALTER TABLE ... SET SCHEMA` SQL (or an equivalently data-preserving plan), preserve object names/IDs, transfer privileges, and update FK relations and raw SQL. Rewire each group's `orm.<old schema>.*` references from an explicit ownership map; do not globally replace `public` with a guessed schema.
7. **Database invariants and analytics.** Add narrowly scoped routines/triggers, verified reporting views, and only measured materialized views. Add refresh/failure observability and prove schedules work on the deployed execution target.
8. **Production rollout.** Apply only after branch verification, migration checksum review, backups/restore point confirmation, data reconciliation, and live catalog baseline. Re-run the read-only inventory, `db verify`, provider sandbox workflows, and authenticated frontend/API checks. Keep compatibility reads only for the documented cutover window, then remove them in a later migration after zero-use evidence.

## Current gate

The live catalog was read-only inspected on 2026-12-02 through the authenticated Neon CLI path. Production database `neondb` is PostgreSQL 17.12 on Neon project `angisoft` (`holy-band-32113416`), primary branch `production` (`br-raspy-morning-ahpup9i8`), and its read-write endpoint is active. The catalog contains 147 application tables plus `_prisma_migrations` in `public`; the only other user schemas are Neon-managed `neon_auth` (9 tables) and `prisma_contract` (3 tables and one sequence). Across the database, the capture found 2,495 columns, 275 constraints, 523 indexes, 14 enums, one installed extension (`plpgsql`), and no user views/materialized views, routines, or non-internal triggers. No `pg_cron` extension is installed. The complete summary and limitations are in `docs/database/live-catalog-baseline.md`.

The target contract emits 244 application models across 23 namespaces plus the Prisma migration row. Existing-model moves, provider-owned data, normalized communication/document templates, organization hierarchy, warehouse structures, survey records, payroll line items, and payroll warehouse facts are authored in migrations `20261202170000` through `20261202310000`. All fifteen restructure migration files have been applied to the disposable production-derived validation branch and reconciled in its Prisma ledger; production remains unchanged. The recurring loaders are idempotent across 17 warehouse fact models and report per-run counts in `LoadBatch`. They include finance, sales, projects, bookings, communications, people, payroll, content, invoices, leads, support, AI runs, Meta insights, website traffic, and security. An authenticated manual refresh and a temporary 15-minute Vercel schedule invoke the enterprise and payroll loaders; the schedule separately refreshes the Meta materialized aggregate. Current integration gates remain: validate all migration scripts and API query paths against namespace ownership, reconcile document-family template metadata, move remaining legacy communications reads/writes, verify provider/source paths, and complete the production API/database cutover. Do not mark the restructure complete until the production API and database are cut over and verified.

## Cutover rehearsal (2026-12-04)

A fresh clone of production (`cutover-rehearsal-20261204`, branch `br-small-cloud-ah7ayk4e`, parent `br-raspy-morning-ahpup9i8`) was migrated end-to-end without touching production.

### Why a dedicated applier

Prisma 8's contract graph cannot route from the live production marker (`36dd9cede4359d…`) to the restructure target (`0a0a665962ded5…`): `db migrate` fails with `MIGRATION.PATH_UNREACHABLE`. The committed restructure SQL is still the source of truth, so `backend/scripts/apply-restructure-migrations.mjs` applies the fifteen files in canonical order and records each in `_prisma_migrations` with the SHA-256 checksum Prisma expects. It mirrors the existing `apply-pending-production-migrations.mjs` pattern:

- dry-run unless `--apply` is passed;
- refuses a ledger row whose checksum differs from the committed SQL, and refuses committed SQL that differs from the validated checksum unless the exact migration is named with `--allow-drift=<name>`;
- takes a PostgreSQL advisory lock per migration;
- inserts the ledger row inside the migration's own transaction, so SQL and ledger commit or roll back together;
- is idempotent: already-applied migrations are skipped and checksum-checked.

`20261202250000_enterprise_domain_warehouse` was edited after the original validation run. The rehearsal applied the committed SQL and proved the resulting schema is identical to the validation branch, so its new checksum (`9b25fc55…`) is now the validated checksum. No `--allow-drift` is needed for a clean run.

### Rehearsal results

Read-only snapshots were captured before and after with `backend/scripts/db-snapshot.mjs`.

| Check | Before | After |
| --- | --- | --- |
| Application tables (excluding `neon_auth`, `prisma_contract`) | 148 (`public`) | 245 across 24 schemas |
| Contract models present | 1 of 245 | 245 of 245 (0 missing) |
| Row-count diffs on pre-existing tables | — | 0 (only `_prisma_migrations` grew 21 → 36) |
| Ledger rows for the restructure | 0 | 15, all finished, none rolled back |
| Brand-new tables | — | 97 provider/enterprise/warehouse tables |

Schema parity against `full-restructure-validation-20261202` (`br-rough-violet-ahqbrnhl`): table, index, foreign-key, check-constraint, unique-constraint, trigger, and column counts match per schema; all 10 views, 1 materialized view, and 36 routines match by definition except `public.gen_salt` (the `pgcrypto` built-in, not application-owned).

Application smoke checks through the compiled Prisma 8 client (`backend/dist/db`) against the rehearsal branch:

- 15 representative reads across `core`, `identity`, `crm`, `bookings`, `projects`, `people`, `finance`, `system`, `security`, `documents`, `warehouse`, `organization`, `communications`, and `storage` all succeeded.
- A transactional create + read of `warehouse.LoadBatch` succeeded and rolled back cleanly, leaving zero rows.
- One initial read returned `CONTRACT.MARKER_READ_FAILED` while the freshly migrated Neon endpoint was warming; an immediate retry succeeded. Treat the first connection after a branch/endpoint wake as a cold-start condition, not a schema fault.

### Production runbook (requires explicit approval)

1. **Protect the restore point.** Confirm Neon PITR/history retention on the production branch and record the pre-cutover timestamp. This is the authoritative rollback.
2. **Preflight.** Re-run `backend/scripts/db-snapshot.mjs` against production and confirm it is still the 148-table `public` baseline with no restructure rows in `_prisma_migrations`. Record the JSON path for post-cutover comparison.
3. **Preview.** Run the applier with `--dry-run` against the production direct (non-pooler) URL. It only reads the ledger and reports pending migrations.
4. **Schedule a short maintenance window.** The new backend code expects namespaced tables, so the old deployment cannot serve traffic once the schema moves. Apply the migration and deploy the matching API build back-to-back; do not leave the migrated database serving old code.
5. **Apply.**
   ```bash
   cd backend
   DATABASE_URL='<production direct URL, no -pooler>' \
     node scripts/apply-restructure-migrations.mjs --apply --db "$DATABASE_URL"
   ```
6. **Verify.**
   - `scripts/db-snapshot.mjs` reports 245 tables, 245/245 contract models, and row-count parity for every pre-existing table.
   - `_prisma_migrations` contains all 15 names under `20261202…`, finished and not rolled back, with the committed checksums.
   - Compare schema objects against the rehearsal/validation branch (table/index/FK/check/unique/trigger/view/routine counts).
   - Run the read and transactional-write smoke probes against production.
   - Exercise the live API: admin login, one CRUD read/write per major domain, and the warehouse refresh endpoint.
7. **Rollback.** If the API cannot be made healthy, restore production to the pre-cutover PITR timestamp (or reset the branch to its pre-cutover state) and redeploy the prior API build. Do not hand-write reverse DDL: the moves are transactional, but PITR is the verified path.

Do not execute steps 4–6 without explicit confirmation of the production target.

