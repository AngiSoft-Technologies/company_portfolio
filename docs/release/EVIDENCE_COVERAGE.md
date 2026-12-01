# Evidence coverage (G8)

> Last verified: 2026-11-30. Every listed bundle has a `manifest.json`, at least one copied log/artifact, a named signer and a PASS/FAIL result. Scratch paths are not used as a source of truth; manifests refer to copied `scratch/...` inputs only as provenance.

| Gate / workstream | Bundle | Result | Notes |
|---|---|---|---|
| G1 — doc counts / ADR | [`2026-11-30-G1-doc-counts`](../evidence/2026-11-30-G1-doc-counts/manifest.json) | PASS | 148 models, 100 `/v1` mounts, 86 admin routes, 41 web routes, 213 permissions, 19 sitemap URLs, canonical robots host. ADR accepted in [`docs/adr/0001`](../adr/0001-backend-deployment-target.md). |
| G2 / G3 — D1 rehearsal | [`2026-11-29-D1-rehearsal`](../evidence/2026-11-29-D1-rehearsal/manifest.json) | PASS | 16→227 permissions, 53→663 grants, 0→6 HR tables, 0→1 migration row. |
| G2 / G3 — D1 production | [`2026-11-29-D1-production`](../evidence/2026-11-29-D1-production/manifest.json) | PASS | Same counts on live production; 213 canonical + 14 legacy aliases; rollback SQL committed. |
| Config seed — rehearsal | [`2026-11-29-D1-config-seed-rehearsal`](../evidence/2026-11-29-D1-config-seed-rehearsal/manifest.json) | PASS | 137 inserted / 0 overwritten / 0 kept; no values logged. |
| Config seed — production | [`2026-11-29-D1-config-seed-production`](../evidence/2026-11-29-D1-config-seed-production/manifest.json) | PASS | 129 inserted / 0 overwritten / 8 kept = 137 keys; no values logged. |
| JSONB bug | [`2026-11-29-D1-setting-jsonb-read-check`](../evidence/2026-11-29-D1-setting-jsonb-read-check/manifest.json) | PASS (bug reproduced + fix exercised) | Live seed after the fix proves the read/write path; no separate read-only post-fix probe. |
| G4 — deployment/health | — | **PENDING** | Awaiting current-SHA deployment and JSON `/health` probes. |
| G5 — smoke suite | — | **PENDING** | `scripts/smoke-deployed.mjs` prepared; not yet executed with credentials. |
| G6 — rollback | [`2026-11-30-G6-D1-rollback-drill`](../evidence/2026-11-30-G6-D1-rollback-drill/manifest.json) | PASS | Disposable branch cloned from production; rollback restored 16/53/0/0. |
| G7 — exclusions | [`docs/release/EXCLUSIONS_REGISTER.md`](EXCLUSIONS_REGISTER.md) | **UNSIGNED** | Draft register exists; board signature is required for PASS. |
| G8 — evidence coverage | This document | **PARTIAL** | G4/G5/G10 live evidence still outstanding. |
| G10 — full suite | [`2026-11-30-G10-backend-full-suite`](../evidence/2026-11-30-G10-backend-full-suite/manifest.json) | PASS | 68 files / 617 tests against disposable unpooled Neon DB. |
| D5 — Vercel build | [`2026-11-30-D5-vercel-build`](../evidence/2026-11-30-D5-vercel-build/manifest.json) | PASS (local) | API, Socket.IO and schedule function bundles regenerated; daemon image Dockerfile hardened. |
| D5 — realtime local proof | [`2026-11-30-D5-realtime-cross-process`](../evidence/2026-11-30-D5-realtime-cross-process/manifest.json) | PASS (local) | WebSocket, JWT handshake, boardroom room join, Redis cross-process fan-out. |
| Static checks | [`2026-11-30-static-checks`](../evidence/2026-11-30-static-checks/manifest.json) | PASS | Root typecheck 12/12, lint 12/12, diff check clean. |
| Workspace build | [`2026-11-30-workspace-build`](../evidence/2026-11-30-workspace-build/manifest.json) | PASS | Web, admin and backend builds green. |

## Manifest integrity checks

```bash
find docs/evidence -name manifest.json | wc -l
grep -R '/tmp/' docs/evidence --include=manifest.json   # must be empty
node -e "const fs=require('fs');for(const f of require('child_process').execSync('find docs/evidence -name manifest.json').toString().trim().split(/\n/)){const m=JSON.parse(fs.readFileSync(f));for(const k of ['id','title','createdAt','gitCommit','gitBranch','environment','commands','outputs','signer','decisionRef','result','notes'])if(!(k in m))throw new Error(f+' missing '+k);}console.log('manifests valid')"
```

G8 cannot be marked PASS while any gate above is PENDING or UNSIGNED.
