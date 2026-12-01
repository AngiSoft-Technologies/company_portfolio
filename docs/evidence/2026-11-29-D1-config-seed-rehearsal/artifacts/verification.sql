-- Read-only post-seed check supplied for sign-off reruns. NOT executed during this capture;
-- the executed proof is logs/config-seed-rehearsal.out (137 inserted, 0 overwritten, 0 kept).
SELECT count(*) AS setting_rows,
       count(*) FILTER (WHERE key LIKE 'config:%') AS config_rows,
       count(*) FILTER (WHERE key LIKE 'secret:%') AS secret_rows
FROM "Setting";
-- Expected total after seed = CONFIG_REGISTRY.length = 137 (see artifacts/config-seed-dryrun.out).
-- No values are printed: secrets remain encrypted in the vault and are never disclosed by the seed script.
-- Rollback: additive upsert only; this rehearsal target needs no rollback. No destructive SQL is committed.
