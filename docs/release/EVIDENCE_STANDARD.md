# Evidence standard

> `/tmp` is a scratch area, never a source of truth. Every release gate and every live write produces an **evidence bundle committed to this repository**.

## Bundle layout

```
docs/evidence/<YYYY-MM-DD>-<task-id>-<short-name>/
  manifest.json
  logs/<name>.log
  artifacts/<name>          # screenshots, JSON responses, SQL output
```

## `manifest.json` schema

| Field | Meaning |
|---|---|
| `id` | Stable bundle id, e.g. `2026-12-01-G2-permission-seed` |
| `title` | Human-readable description |
| `createdAt` | ISO 8601 timestamp |
| `gitCommit` | Full SHA of the code being verified |
| `gitBranch` | Branch name |
| `environment` | `production` / `staging` / `local-clean` |
| `commands` | Exact commands executed, in order |
| `outputs` | `{ path, sha256, bytes }` per captured output |
| `signer` | Named person (never "agent" or blank) |
| `decisionRef` | `D1` / `D2` / `D3` / `none` |
| `result` | `PASS` / `FAIL` |
| `notes` | Deviations, residual risk, follow-up ticket |

## Capture helper

```bash
node scripts/capture-evidence.mjs \
  --id 2026-12-01-G2-permission-seed \
  --title "Permission count verification" \
  --command "psql -c 'SELECT count(*) FROM \"Permission\";'" \
  --output /tmp/opencode/permission-count.out \
  --signer "DB Owner Name" \
  --decision D1 \
  --result PASS
```

The helper copies the output into the bundle, hashes it and writes `manifest.json`. It refuses to run if the output file is missing or `signer` is absent.

## Rules

1. A claim without a bundle is a claim, not evidence.
2. Bundles are immutable after sign-off; corrections are new bundles with a `supersedes` note.
3. Retention: 90 days minimum; release bundles are retained indefinitely.
4. Drift is detected mechanically (`pnpm verify:docs`), not by memory.
