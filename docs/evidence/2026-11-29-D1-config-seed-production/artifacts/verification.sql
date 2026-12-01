-- Read-only post-seed check supplied for sign-off reruns. NOT executed during this capture;
-- the executed proof is logs/config-seed-production.out (129 inserted, 0 overwritten, 8 kept).
SELECT count(*) AS setting_rows,
       count(*) FILTER (WHERE key LIKE 'config:%') AS config_rows,
       count(*) FILTER (WHERE key LIKE 'secret:%') AS secret_rows
FROM "Setting";
-- Expected total after seed = 129 + 8 = 137 = CONFIG_REGISTRY.length
-- (see artifacts/config-seed-dryrun.out). No values are printed by the seed script.
-- Rollback: no destructive rollback is committed. The seed is an additive upsert; re-run
-- with `--force` after restoring env-sourced values if a key must be reset. Do not blind-delete rows.
