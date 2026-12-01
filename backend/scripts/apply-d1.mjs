#!/usr/bin/env node
// Apply the approved D1 database writes (permission seed + HR additive migration)
// to the URL in D1_TARGET_URL. Never reads credentials from committed files.
// See docs/release/VERIFICATION_QUERIES.md and docs/release/sql/D1-rollback.sql.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Client } = pg;
const url = process.env.D1_TARGET_URL;
if (!url) {
  console.error('D1_TARGET_URL is required');
  process.exit(2);
}
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');
const seedSql = read('docs/release/sql/D1-permission-seed.sql');
const hrSql = read('docs/release/sql/D1-hr-migration.sql');
const hrName = '20261123040000_hr_recruiting_contracts_orders';
const checksum = createHash('sha256').update(hrSql).digest('hex');

const verifySql = `
  SELECT
    (SELECT count(*)::int FROM "Permission") AS permissions,
    (SELECT count(DISTINCT key)::int FROM "Permission") AS distinct_keys,
    (SELECT count(*)::int FROM "RolePermission") AS grants,
    (SELECT count(*)::int FROM information_schema.tables
      WHERE table_schema='public' AND table_name IN
      ('JobRequisition','Candidate','Offer','Contract','SalesOrder','SalesOrderLineItem')) AS hr_tables,
    (SELECT count(*)::int FROM _prisma_migrations WHERE migration_name='${hrName}') AS hr_migration_rows
`;

const client = new Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();
const result = { startedAt: new Date().toISOString(), before: null, after: null };
try {
  result.before = (await client.query(verifySql)).rows[0];
  if (!process.argv.includes('--verify-only')) {
    await client.query('BEGIN');
    await client.query(seedSql);
    await client.query(hrSql);
    await client.query(
      `INSERT INTO _prisma_migrations
        (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
       SELECT gen_random_uuid()::text, $1::text, now(), $2::text, NULL, NULL, now(), 1
       WHERE NOT EXISTS (SELECT 1 FROM _prisma_migrations WHERE migration_name = $2::text)`,
      [checksum, hrName],
    );
    await client.query('COMMIT');
  }
  result.after = (await client.query(verifySql)).rows[0];
  result.checksum = checksum;
  result.finishedAt = new Date().toISOString();
  console.log(JSON.stringify(result, null, 2));
} catch (err) {
  await client.query('ROLLBACK').catch(() => undefined);
  console.error('D1 apply failed, transaction rolled back:', err?.message || err);
  process.exitCode = 1;
} finally {
  await client.end();
}
