# Read-only verification queries

All queries below are **read-only**. They require approval only to *change* what they measure. Run them against the target database with the standard `DATABASE_URL` and commit the output as an evidence bundle.

## 1. Permission registry (gate G2)

```sql
SELECT count(*) AS permission_count FROM "Permission";
-- Verified after D1 production write: 227 = 213 canonical registry keys + 14 legacy keys
-- (pre-write 16). Evidence: docs/evidence/2026-11-29-D1-production/manifest.json.
-- The additive seed never deletes legacy rows. Only 2 of the 16 legacy keys
-- (analytics.view, staff.view) are also canonical; the other 14 remain for
-- backward compatibility and are resolved through canonicalKey() aliases in
-- backend/src/modules/identity/services/effectivePermissions.ts.
```

```sql
SELECT count(DISTINCT key) AS distinct_keys FROM "Permission";
-- Verified after D1: 227 distinct keys (pre-write 16). Coverage check: all 213 keys
-- from permissionRegistry.ts must be present in the table (verified by set comparison
-- on the rehearsal branch; zero missing). Do not delete the 14 legacy keys to force
-- a cosmetic 213.
```

```sql
SELECT r.key AS role, p.key AS permission
FROM "RolePermission" rp
JOIN "AppRole" r ON r.id = rp."roleId"
JOIN "Permission" p ON p.id = rp."permissionId"
ORDER BY r.key, p.key;
-- Verified after D1: 663 grants (53 pre-existing + 610 net new);
-- every canonical registry key has at least one role grant.
```

## 2. HR additive migration (gate G3)

```sql
SELECT table_name
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_name IN (
    'JobRequisition', 'Candidate', 'Offer',
    'Contract', 'SalesOrder', 'SalesOrderLineItem'
  )
ORDER BY table_name;
-- Verified after D1: 6 rows (pre-write 0)
```

```sql
SELECT migration_name, finished_at
FROM _prisma_migrations
WHERE migration_name LIKE '%20261123040000_hr_recruiting_contracts_orders%';
-- Verified after D1: 1 row with finished_at set (pre-write 0), checksum
-- c91cdac644c8167bb8648382319780e37af266baf753415f542c27bf2fe59ce7
-- (sha256 of docs/release/sql/D1-hr-migration.sql).
```

## 3. Money column types (Phase 7 evidence)

```sql
SELECT data_type, numeric_precision, numeric_scale, count(*)
FROM information_schema.columns
WHERE table_schema = 'public'
  AND data_type IN ('numeric', 'double precision', 'real', 'money')
GROUP BY data_type, numeric_precision, numeric_scale;
-- Expected: numeric(18,2) only; zero double precision / real / money rows
```

## 4. Provider and agent state (context only)

```sql
SELECT
  (SELECT count(*) FROM "ProviderConnection") AS provider_connections,
  (SELECT count(*) FROM "FinanceTransaction") AS finance_transactions,
  (SELECT count(*) FROM "AgentRun") AS agent_runs;
-- Expected pre-provisioning: 0, 0, >0
```

## 5. Deployment health (gate G4)

```bash
for host in api.angisoft.co.ke www.angisoft.co.ke admin.angisoft.co.ke; do
  echo "== $host"
  curl -sS -o /tmp/opencode/health-$host.out -w '%{http_code} %{content_type}\n' \
    "https://$host/health"
  head -c 200 /tmp/opencode/health-$host.out; echo
done
# Expected: 200 application/json with a JSON body on each host
```

## 6. Runtime config seed / scalar JSONB (D1, closed)

```sql
SELECT count(*) AS setting_rows,
       count(*) FILTER (WHERE key LIKE 'config:%') AS config_rows,
       count(*) FILTER (WHERE key LIKE 'secret:%') AS secret_rows
FROM "Setting";
-- Registry size = 137 keys. Rehearsal: 137 inserted / 0 overwritten / 0 kept.
-- Production: 129 inserted / 0 overwritten / 8 kept (129 + 8 = 137).
-- Evidence: docs/evidence/2026-11-29-D1-config-seed-rehearsal/manifest.json
--           docs/evidence/2026-11-29-D1-config-seed-production/manifest.json
-- Do not print secret values; the seed logs key names only.
```

```sql
SELECT key, value::text AS value_json_text FROM "Setting" WHERE key = 'config:PAYPAL_ENV';
-- Scalar JSON string "sandbox" broke the Prisma 8 `pg/jsonb@1` decoder before the fix
-- ("Unexpected token 's', \"sandbox\" is not valid JSON"). backend/src/shared/services/settingRows.ts
-- now casts `value` to text and parses it in app code. Evidence:
-- docs/evidence/2026-11-29-D1-setting-jsonb-read-check/manifest.json (pre-fix failure +
-- post-fix proof via the successful production seed bundle). This SQL is supplied for
-- sign-off reruns; its post-fix result was NOT captured in the D1 bundles.
```

## 7. D1 rollback reference

`docs/release/sql/D1-rollback.sql` (copied into both D1 write bundles) restores the exact pre-write snapshot: 16 permissions / 53 grants / 0 HR tables / 0 HR migration rows. It was **not executed**; do not use it to delete the 14 legacy permission aliases outside a controlled rollback.

All `/tmp/opencode/*` files were scratch inputs only. The committed bundles under `docs/evidence/` are the source of truth; do not cite scratch paths as release evidence.
