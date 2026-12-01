# Production Candidate 1.0 — go/no-go checklist

> **Rule:** every gate must be **PASS** before release. A single FAIL or UNVERIFIED is a **no-go**, announced before 06:00 EAT on 2026-12-01. No silent release, no "we will fix it after".
> Evidence for each gate must be committed under `docs/evidence/` per `EVIDENCE_STANDARD.md`.

| Gate | Criterion | Evidence required | Owner | Status |
|---|---|---|---|---|
| G1 | ADR 0001 signed; authoritative deployment target recorded | Signed `docs/adr/0001-backend-deployment-target.md` — **Vercel-only accepted**; [drift-check bundle](../evidence/2026-11-30-G1-doc-counts/manifest.json) | Board / Release Captain | PASS |
| G2 | `Permission` count = 227 (213 canonical + 14 legacy aliases) and role grants verified | [D1 rehearsal](../evidence/2026-11-29-D1-rehearsal/manifest.json) + [D1 production](../evidence/2026-11-29-D1-production/manifest.json): 16→227 permissions, 53→663 grants, rollback SQL | DB Owner | **PASS (live D1)** |
| G3 | HR additive migration applied; 6 tables + migration row present | Same D1 bundles: 0→6 tables, 0→1 `_prisma_migrations` row, checksum `c91cdac6…`, rollback SQL | DB Owner | **PASS (live D1)** |
| G4 | Current HEAD deployed; `/health` returns JSON on all three hosts | Curl probes with status + content type | Infra Owner | PENDING |
| G5 | Smoke suite green: login, booking enquiry, portal login, admin health, one agent run | Evidence bundle with step results | QA Owner | PENDING |
| G6 | Rollback path tested on the inactive slot | [D1 rollback drill](../evidence/2026-11-30-G6-D1-rollback-drill/manifest.json): disposable Neon branch cloned from production; 227/663/6/1 → 16/53/0/0 with `D1-rollback.sql` (sha256 `87b68735…`) | Infra Owner | **PASS** |
| G7 | Exclusions register signed (payments, providers, Meta, HR tables, live-money E2E, Lighthouse, security sign-off) | [Prepared register](../release/EXCLUSIONS_REGISTER.md) — 7 draft exclusions; **board signatures outstanding**, so not PASS | Board | **PREPARED / UNSIGNED** |
| G8 | Evidence bundle for G1–G7 committed | [Coverage register](../release/EVIDENCE_COVERAGE.md) maps 12 committed bundles to gates; manifests have no `/tmp` source-of-truth references. G4/G5/G10 evidence still missing | Evidence Scribe | **PARTIAL** |
| G9 | Frontend rewrites and CSP point at the Vercel backend origin (D4) | Config already targets `api.angisoft.co.ke`; DNS repoint external | Infra Owner | CONFIG PASS / DNS EXTERNAL |
| G10 | Scheduler/workers/realtime re-platformed on Vercel (D5) | [Vercel build bundle](../evidence/2026-11-30-D5-vercel-build/manifest.json) + [local cross-process realtime proof](../evidence/2026-11-30-D5-realtime-cross-process/manifest.json) + [full suite](../evidence/2026-11-30-G10-backend-full-suite/manifest.json) are green; **deployed** agent sweep + realtime smoke still required | Release Captain | **IN PROGRESS — HARD GATE, NOT COMPLETE** |

Additional D1 evidence not mapped to a numbered gate: runtime config seed [rehearsal](../evidence/2026-11-29-D1-config-seed-rehearsal/manifest.json) (137 inserted) and [production](../evidence/2026-11-29-D1-config-seed-production/manifest.json) (129 inserted / 8 kept), plus the scalar JSONB `Setting.value` failure + code fix [bundle](../evidence/2026-11-29-D1-setting-jsonb-read-check/manifest.json). These close the D1 database tasks only; they do **not** satisfy G4–G7 or G10. A D1 `PASS` is not a release GO while G10 is unverified.

## Pre-mortem (reviewed 2026-11-29)

| Failure scenario | Guard |
|---|---|
| Agent scheduler absent on Vercel | D5: re-platformed scheduler/workers/realtime + G10 hard gate; **no exclusion accepted** |
| Permission seed partially applied | G2 pre/post counts + idempotent SQL + rollback |
| Stale build shipped again | G4 uses commit SHA comparison, not "deploy succeeded" |
| Health endpoint returns SPA HTML | G4 asserts `application/json` |
| Board believes Enterprise GA was delivered | G7 exclusions register, signed |

## Sign-off

- Release Captain: ______________________  Date: __________
- DB Owner: ______________________  Date: __________
- Infra Owner: ______________________  Date: __________
- Board approver: ______________________  Date: __________
- Final verdict: **GO / NO-GO** (circle one) · Time: __________
