# Production Enterprise Programme — execution tracker

> **Status:** ACTIVE · **Started:** 2026-11-29 · **Release target:** Production Candidate 1.0, 2026-12-01
> **Authority:** board decisions D1–D3 are recorded below. No live write, redeploy or credential rotation may proceed without the relevant decision.
> **Method:** see `docs/release/EVIDENCE_STANDARD.md`, `docs/release/GO_NO_GO_CHECKLIST.md`, `docs/adr/0001-backend-deployment-target.md`.

## 1. Task register

Status vocabulary: **NOT STARTED** · **PREPARED** (artefacts ready, approval/access outstanding) · **IN PROGRESS** · **BLOCKED** · **DONE** (evidence bundle committed).

| # | Task | Track | Owner (role) | Method | Exit evidence | Status | Target | Blocking decision |
|---|---|---|---|---|---|---|---|---|
| 1 | Permission seed (16 → 227: 213 canonical + 14 aliases) | A | DB Owner | Expand–contract, idempotent SQL, `EXPLAIN` dry-run, pre/post counts | [Rehearsal](../evidence/2026-11-29-D1-rehearsal/manifest.json) + [production](../evidence/2026-11-29-D1-production/manifest.json) bundles: 16→227 permissions, 53→663 grants, rollback SQL | **DONE (live)** | 29 Nov | **D1 ACCEPTED** |
| 2 | Redeploy current HEAD + health verification | A | Infra Owner | Blue/green, 10% canary, JSON health probe | Probe output + smoke suite + error-rate observation | PREPARED / BLOCKED | Tue 1 Dec | **D2** |
| 3 | Deployment path reconciliation | A | Release Captain | ADR + weighted decision matrix | Signed ADR (ACCEPTED Vercel-only) | DONE | 29 Nov | **D2 — ACCEPTED** |
| 4 | HR additive migration (6 tables) | A | DB Owner | Expand–contract, backup, post-write table count | [Rehearsal](../evidence/2026-11-29-D1-rehearsal/manifest.json) + [production](../evidence/2026-11-29-D1-production/manifest.json) bundles: 0→6 tables, 0→1 `_prisma_migrations` row, checksum `c91cdac6…`, rollback SQL | **DONE (live)** | 29 Nov | **D1 ACCEPTED** |
| 5 | Disposable integration DB | B | DB Owner | Neon branch from current schema, secret injection, full suite | [Full suite bundle](../evidence/2026-11-30-G10-backend-full-suite/manifest.json): 68 files / 617 tests incl. `integration.spec.ts`, unpooled endpoint | **DONE** | 30 Nov | none |
| 6 | Exploit-validated security audit | B | Security Lead | STRIDE + OWASP, staging accounts, PoC per finding, re-test | Findings + clean re-test + residual-risk memo | BLOCKED | Fri 5 Dec | staging + Strix model |
| 7 | Lighthouse TBT budget | B | Performance Lead | Clean-host A/B, blank-page control, profile the delta | Signed measurement report + budget gate | IN PROGRESS / BLOCKED | Fri 5 Dec | clean host |
| 8 | Webhook token rotation + 11 callbacks | B | Security Lead | Rotation runbook with overlap, callback register, signature tests | Revoked-token proof + 11 URLs confirmed | BLOCKED | Week 1 | provider access |
| 9 | Vault/config seed live write | B | DB Owner | Dry-run + approval + post-write query | [Rehearsal](../evidence/2026-11-29-D1-config-seed-rehearsal/manifest.json) 137 inserted/0 overwritten/0 kept; [production](../evidence/2026-11-29-D1-config-seed-production/manifest.json) 129 inserted/0 overwritten/8 kept (=137 keys); no values logged | **DONE (live)** | 29 Nov | **D1 ACCEPTED** |
| 10 | Provider credentials + live money E2E | C | External Partnerships Owner | Sandbox → small live → scale, idempotent webhooks | Reconciled live transaction | BLOCKED | Weeks 2–3 | external |
| 11 | Meta App Review / consent | C | External Partnerships Owner | Dependency register, board sponsor, capability gates | Approval artefacts | BLOCKED | Weeks 2–4 | external sponsor |
| 12 | Live authenticated admin theme matrix | C | QA Owner | Authenticated E2E, seeded users, screenshot diff | 82 routes × 3 themes evidence | BLOCKED | Week 2 | D2 + credentials |
| 13 | Documentation accuracy remediation | C | Release Captain | Docs-as-code + CI count assertions + drift register | [verify:docs bundle](../evidence/2026-11-30-G1-doc-counts/manifest.json): all 8 checks green | **DONE** | 30 Nov | none |
| 14 | Reproducible evidence standard | C | Evidence Scribe | Signed immutable bundles, no `/tmp` as source of truth | 12 committed bundles; [coverage register](EVIDENCE_COVERAGE.md) maps bundles to gates; no `/tmp` source-of-truth references; G8 still needs G4/G5/G10 | **DONE (framework) / gate G8 pending** | 30 Nov | none |

| 15 | Frontend rewrites/CSP → Vercel backend origin (ADR C1) | C | Infra Owner | Keep `api.angisoft.co.ke`; repoint DNS to Vercel | Config already correct; DNS external | CONFIG VERIFIED / DNS EXTERNAL | Week 1 | **D4 ACCEPTED** |
| 16 | Re-platform scheduler/workers/realtime on Vercel (ADR C2) | B | Release Captain | Vercel Schedules + Redis pub/sub; no exclusion accepted | [Build bundle](../evidence/2026-11-30-D5-vercel-build/manifest.json) + [local cross-process realtime proof](../evidence/2026-11-30-D5-realtime-cross-process/manifest.json); deployed sweep + smoke still outstanding | **IN PROGRESS — HARD GATE** | Tue 1 Dec | **D5 ACCEPTED** |
| 17 | Vercel deploy workflow (ADR C3) | B | Infra Owner | Add gated Vercel deploy workflow to CI | `.github/workflows/vercel-deploy.yml`: manual preview/prod, SHA pin, token secrets, health probe; dry run pending | **PREPARED** (workflow committed, not exercised) | 30 Nov | D4 / CI secrets |
| 18 | Scalar JSONB `Setting.value` decode fix | A | DB Owner / Backend Owner | Reproduce decoder failure, cast `value::text`, parse in app code | [Bug + fix bundle](../evidence/2026-11-29-D1-setting-jsonb-read-check/manifest.json) + successful [production seed](../evidence/2026-11-29-D1-config-seed-production/manifest.json) | **DONE (code) / live seed exercised** | 29 Nov | **D1 ACCEPTED** |

## 2. Decision log

| ID | Decision needed | Recommendation | Owner | Status |
|---|---|---|---|---|
| **D1** | Approve live Neon writes: permission seed, HR migration, vault/config seed | **ACCEPTED with rollback** (2026-11-29): maintenance window, pre/post counts, tested rollback, evidence bundle. Executed 2026-11-29: [rehearsal](../evidence/2026-11-29-D1-rehearsal/manifest.json), [production](../evidence/2026-11-29-D1-production/manifest.json), [config rehearsal](../evidence/2026-11-29-D1-config-seed-rehearsal/manifest.json), [config production](../evidence/2026-11-29-D1-config-seed-production/manifest.json), [JSONB fix](../evidence/2026-11-29-D1-setting-jsonb-read-check/manifest.json) | Board | **ACCEPTED — LIVE WRITES COMPLETE** |
| **D2** | Authoritative backend deployment target | **ACCEPTED: Vercel-only** (2026-11-29). Fly retained as rollback/fallback. See `docs/adr/0001-backend-deployment-target.md` | Board | **ACCEPTED** |
| **D4** | Vercel backend production origin | **ACCEPTED: keep `api.angisoft.co.ke`**. Frontend rewrites/CSP already target it; DNS must be repointed to Vercel (external, not in repo) | Board | **ACCEPTED** |
| **D5** | AI Workforce + workers + Socket.IO on Vercel | **ACCEPTED: re-platform before Tuesday**. No exclusion will be signed; if the re-platform is not verified by G10, Tuesday is a no-go | Board | **ACCEPTED — IN PROGRESS** |
| **D3** | Accept Tuesday as Production Candidate (not Enterprise GA) and nominate external-partnerships owner | Accept; nominate named executive sponsor | Board | **AWAITING** |

Any decision unanswered for 24h is treated as **not approved**; the affected item is excluded from the release and the exclusions register is updated.

## 3. Risk register

| Risk | Trigger | Mitigation | Owner |
|---|---|---|---|
| Re-platform incomplete by Tuesday | D5 scope exceeds 48h | Hard gate G10; no-go if agent sweep + realtime are not verified | Release Captain |
| Permission seed applied without reconciliation | No pre/post count | Count queries + rollback script in evidence bundle — closed by [D1 production bundle](../evidence/2026-11-29-D1-production/manifest.json) | DB Owner |
| Live money movement without sign-off | Provider credentials arrive early | Explicitly excluded from Candidate 1.0 | Release Captain |
| Security sign-off remains PARTIAL | No staging target by Fri | Board accepts residual risk in writing, or GA is delayed | Security Lead |
| Evidence lost in `/tmp` | Gate uses scratch files | Evidence standard enforces committed bundles | Evidence Scribe |

## 4. Cadence

- 08:00 daily standup, 16:00 blocker review (15 minutes each). D4 and D5 are the two new critical-path decisions.
- 06:00 Tue final go/no-go against `GO_NO_GO_CHECKLIST.md`.
- Friday steering review; weekly board RAG update.
- Scope freeze from 2026-11-30 00:00: release-blocking fixes only.

## 5. Related documents

- `docs/release/GO_NO_GO_CHECKLIST.md`
- `docs/release/EVIDENCE_STANDARD.md`
- `docs/release/EVIDENCE_COVERAGE.md`
- `docs/release/EXCLUSIONS_REGISTER.md`
- `docs/release/VERIFICATION_QUERIES.md`
- `docs/release/DOC_DRIFT_REGISTER.md`
- `docs/adr/0001-backend-deployment-target.md`
