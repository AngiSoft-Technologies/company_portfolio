-- D1 production verification query (identical to backend/scripts/apply-d1.mjs:24-33).
-- Output is captured in logs/d1-production.json with pre/post counts.
SELECT
  (SELECT count(*)::int FROM "Permission") AS permissions,
  (SELECT count(DISTINCT key)::int FROM "Permission") AS distinct_keys,
  (SELECT count(*)::int FROM "RolePermission") AS grants,
  (SELECT count(*)::int FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name IN
    ('JobRequisition','Candidate','Offer','Contract','SalesOrder','SalesOrderLineItem')) AS hr_tables,
  (SELECT count(*)::int FROM _prisma_migrations
    WHERE migration_name = '20261123040000_hr_recruiting_contracts_orders') AS hr_migration_rows;

-- Observed here: before 16/16/53/0/0 -> after 227/227/663/6/1.
-- 227 = 213 canonical registry keys + 14 legacy aliases; no legacy Permission rows were deleted.
-- Rollback reference: artifacts/D1-rollback.sql (restores 16 permissions / 53 grants / 0 HR tables).
