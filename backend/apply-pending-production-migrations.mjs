#!/usr/bin/env node
// Apply the two additive SQL migrations currently tracked as pending in
// docs/PRODUCTION_READINESS.md. This is intentionally an explicit, opt-in
// release operation; it is never part of the regular application build.
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Client } = pg;
const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is required');
  process.exit(2);
}
if (!process.argv.includes('--apply')) {
  console.error('Pass --apply to execute the pending production migrations.');
  process.exit(2);
}

const root = path.dirname(fileURLToPath(import.meta.url));
const migrations = [
  '20261123050000_add_assignment_scope_models',
  '20261123060000_phase2_delivery_slices',
];
// Neon recommends direct connections for schema changes. Vercel's application
// secret is pooled; preserve its credentials/database/options while switching
// only the standard Neon host from `-pooler` to its direct endpoint.
const connectionUrl = new URL(url);
if (connectionUrl.hostname.includes('-pooler.')) {
  connectionUrl.hostname = connectionUrl.hostname.replace('-pooler.', '.');
}
const client = new Client({ connectionString: connectionUrl.toString(), ssl: { rejectUnauthorized: false } });
await client.connect();

try {
  const ledger = await client.query(`
    SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS exists
  `);
  if (!ledger.rows[0]?.exists) throw new Error('Production migration ledger is missing');

  const results = [];
  for (const name of migrations) {
    const file = path.join(root, 'prisma', 'migrations', name, 'migration.sql');
    const sql = readFileSync(file, 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');
    const expectedTables = [...sql.matchAll(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+"([^"]+)"/gi)]
      .map((match) => match[1]);
    if (!expectedTables.length) throw new Error(`${name}: no expected tables found in SQL`);

    await client.query('BEGIN');
    try {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`angisoft-migration:${name}`]);
      const prior = await client.query(
        'SELECT checksum FROM "_prisma_migrations" WHERE migration_name = $1 AND rolled_back_at IS NULL ORDER BY started_at DESC LIMIT 1',
        [name],
      );
      let applied = false;
      if (prior.rowCount) {
        if (prior.rows[0].checksum !== checksum) {
          throw new Error(`${name}: migration ledger checksum differs from the committed SQL`);
        }
      } else {
        await client.query(sql);
        await client.query(
          `INSERT INTO "_prisma_migrations"
            (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
           VALUES ($1, $2, now(), $3, NULL, NULL, now(), 1)`,
          [randomUUID(), checksum, name],
        );
        applied = true;
      }

      const tableCheck = await client.query(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = 'public' AND table_name = ANY($1::text[])`,
        [expectedTables],
      );
      const found = new Set(tableCheck.rows.map((row) => row.table_name));
      const missing = expectedTables.filter((table) => !found.has(table));
      if (missing.length) throw new Error(`${name}: expected tables missing after apply: ${missing.join(', ')}`);
      await client.query('COMMIT');
      results.push({ migration: name, status: applied ? 'applied' : 'already applied', tablesVerified: found.size });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    }
  }

  const owner = await client.query(
    'SELECT id, role::text AS role FROM "Employee" WHERE lower(email) = $1',
    ['sangera@angisoft.co.ke'],
  );
  if (owner.rowCount !== 1) {
    throw new Error(`Expected exactly one sangera@angisoft.co.ke account; found ${owner.rowCount}`);
  }
  const roleCorrected = owner.rows[0].role !== 'SUPER_ADMIN';
  if (roleCorrected) {
    await client.query('UPDATE "Employee" SET role = $1, "updatedAt" = now() WHERE id = $2', [
      'SUPER_ADMIN',
      owner.rows[0].id,
    ]);
  }
  console.log(JSON.stringify({
    completedAt: new Date().toISOString(),
    migrations: results,
    owner: { email: 'sangera@angisoft.co.ke', role: 'SUPER_ADMIN', roleCorrected },
  }, null, 2));
} catch (error) {
  console.error('Production migration run failed:', error?.message || error);
  process.exitCode = 1;
} finally {
  await client.end();
}
