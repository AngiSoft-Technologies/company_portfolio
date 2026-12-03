#!/usr/bin/env node
/**
 * Apply the 2026-12-02 database restructure migrations.
 *
 * These fifteen migrations were authored and validated against a disposable
 * production-derived Neon branch, but Prisma 8's contract graph cannot route
 * from the live production marker to the restructure target
 * (MIGRATION.PATH_UNREACHABLE). This runner applies the committed SQL in
 * canonical order and records each file in the Prisma migration ledger with the
 * SHA-256 checksum Prisma expects, mirroring `scripts/apply-pending-production-migrations.mjs`.
 *
 * Safety rules:
 *   - dry-run unless `--apply` is passed;
 *   - a ledger row with a different checksum aborts the run (changed SQL must be
 *     re-validated, not silently applied);
 *   - each migration and its ledger row commit atomically;
 *   - a PostgreSQL advisory lock serialises concurrent releases.
 *
 * Usage:
 *   DATABASE_URL=... node scripts/apply-restructure-migrations.mjs --dry-run
 *   DATABASE_URL=... node scripts/apply-restructure-migrations.mjs --apply
 *   node scripts/apply-restructure-migrations.mjs --apply --db postgres://...
 */
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Client } = pg;

/** Canonical order, matching the validated branch ledger. */
const MIGRATIONS = [
  '20261202170000_move_finance_models_to_schema',
  '20261202180000_restructure_existing_model_schemas',
  '20261202190000_create_provider_owned_data',
  '20261202200000_backfill_provider_owned_records',
  '20261202210000_backfill_normalized_communication_templates',
  '20261202220000_enterprise_organization_and_warehouse',
  '20261202230000_enterprise_warehouse_refresh',
  '20261202240000_warehouse_organization_scopes',
  '20261202250000_enterprise_domain_warehouse',
  '20261202260000_assign_existing_workforce_to_organization',
  '20261202270000_document_template_specialization',
  '20261202280000_guard_contract_term_lifecycle',
  '20261202290000_normalize_crm_surveys',
  '20261202300000_normalize_payroll_components',
  '20261202310000_warehouse_payroll_facts',
];

/**
 * Checksums recorded on `full-restructure-validation-20261202`
 * (`br-rough-violet-ahqbrnhl`). A deviation means the committed SQL changed
 * after validation and must be reviewed before it is applied anywhere.
 */
const VALIDATED_CHECKSUMS = {
  '20261202170000_move_finance_models_to_schema': '193f454bee4b53b68979c237d3a24965799368dd21762c70a9509eb6d6bf430c',
  '20261202180000_restructure_existing_model_schemas': '24b2e1d6b762600bf6857832dac81fc14758731bd5482d5d6dd72a1458920a10',
  '20261202190000_create_provider_owned_data': 'b119996ad7a0c9de11a56e8b74c740b0ad6e9089975f5b56e6d0ca7ae132d0dc',
  '20261202200000_backfill_provider_owned_records': '61b62beeea9daaa8d0f2a2e6ed1b1f8dcd4875a0e5eddf1052e42eae2b806090',
  '20261202210000_backfill_normalized_communication_templates': 'ab33252fd3e150f5957ff4c0f924d9e37c69311462e6f24e99a2a34d51801919',
  '20261202220000_enterprise_organization_and_warehouse': '40ba9eeaeac61caf86f56bdbfa6f1b5aa5634dbabe58536658b5abc2b9d19542',
  '20261202230000_enterprise_warehouse_refresh': '56d61adecc98292270c7f2c90fb5b17d1f152f3a5f8f473573297455007730c7',
  '20261202240000_warehouse_organization_scopes': 'b79ea71b54202416e3993f7ce094f98690d03bf11b95082b68ebb73c885494cc',
  // Re-validated 2026-12-04 on `cutover-rehearsal-20261204`: the edited SQL
  // produced a schema identical to the validation branch (table/index/FK/
  // constraint/trigger/column/routine/view counts and definitions all match).
  '20261202250000_enterprise_domain_warehouse': '9b25fc5523c0e4cc6de8edb614d8c3c29de909329a939763b7374c368722b67b',
  '20261202260000_assign_existing_workforce_to_organization': '9d316834ac7b72866fd5d9f6889e3d7dc74766f1bdf50efe14c7a5f8023e5dfc',
  '20261202270000_document_template_specialization': '553c40bf2e9fff1075f4ca735bb78edb644d2deea3b5639db9cc9a3af7a36e2b',
  '20261202280000_guard_contract_term_lifecycle': 'c05869bb93fa30ed066e71f6ef4def63a305a30867f44bc2dc753166c746cc49',
  '20261202290000_normalize_crm_surveys': '842dcaf63ca230b2a1e7f392581bc07ad4aa0eae96d45d725dc886b5a47564f4',
  '20261202300000_normalize_payroll_components': 'acb3d5d98970cb4ef70e045ad9cb017319ab1819b2b6896b7cfc64c62604e56f',
  '20261202310000_warehouse_payroll_facts': '011bbf86c2cfdc44f0c65739868c1ecaf1344a25d50bb38c664d64a581a911a9',
};

function arg(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const apply = process.argv.includes('--apply');
const dryRun = !apply;
/**
 * Migrations edited after the validation-branch run. The rehearsal applies the
 * committed SQL and compares the resulting schema; the checksum then joins
 * VALIDATED_CHECKSUMS. Anything else must fail closed.
 */
const allowedDrift = new Set(
  process.argv
    .filter((entry) => entry.startsWith('--allow-drift='))
    .map((entry) => entry.slice('--allow-drift='.length)),
);

/** Prisma 8 uses direct connections for schema changes; strip the pooler host. */
function directUrl(raw) {
  if (!raw) return raw;
  const url = new URL(raw);
  if (url.hostname.includes('-pooler.')) {
    url.hostname = url.hostname.replace('-pooler.', '.');
  }
  url.searchParams.delete('channel_binding');
  return url.toString();
}

function readMigration(name) {
  const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'prisma', 'migrations', name, 'migration.sql');
  return readFileSync(file, 'utf8');
}

/**
 * Add the ledger insert to the migration's own transaction. Files without an
 * explicit transaction are wrapped. The checksum still covers the original file.
 */
function withLedgerInsert(sql, insertSql) {
  const hasTransaction = /(^|\n)\s*BEGIN\s*;/i.test(sql);
  if (!hasTransaction) return `BEGIN;\n${sql}\n${insertSql}\nCOMMIT;`;
  const lastCommit = sql.lastIndexOf('COMMIT;');
  if (lastCommit < 0) throw new Error('migration opens a transaction but never commits');
  return `${sql.slice(0, lastCommit)}${insertSql}\n${sql.slice(lastCommit)}`;
}

const databaseUrl = directUrl(arg('--db') || process.env.DATABASE_URL);
if (!databaseUrl) {
  console.error('DATABASE_URL or --db is required');
  process.exit(2);
}

const client = new Client({
  connectionString: databaseUrl,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 30000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
});
await client.connect();

const results = [];
try {
  const ledger = await client.query(`
    SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS exists
  `);
  if (!ledger.rows[0]?.exists) throw new Error('Migration ledger is missing');

  for (const name of MIGRATIONS) {
    const sql = readMigration(name);
    const checksum = createHash('sha256').update(sql).digest('hex');
    const validated = VALIDATED_CHECKSUMS[name];
    if (validated && validated !== checksum && !allowedDrift.has(name)) {
      throw new Error(
        `${name}: committed SQL (${checksum}) differs from the validated checksum (${validated}); re-validate on a branch before applying`,
      );
    }

    const prior = await client.query(
      `SELECT checksum, rolled_back_at FROM "_prisma_migrations"
       WHERE migration_name = $1 ORDER BY started_at DESC LIMIT 1`,
      [name],
    );
    if (prior.rowCount && !prior.rows[0].rolled_back_at) {
      if (prior.rows[0].checksum !== checksum) {
        throw new Error(`${name}: ledger checksum differs from the committed SQL`);
      }
      results.push({ name, status: 'already-applied' });
      continue;
    }

    if (dryRun) {
      results.push({ name, status: 'pending' });
      continue;
    }

    const lockKey = `angisoft-restructure:${name}`;
    await client.query('SELECT pg_advisory_lock(hashtext($1))', [lockKey]);
    try {
      const insertSql = `INSERT INTO "_prisma_migrations"
        (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count)
        VALUES ('${randomUUID()}', '${checksum}', now(), '${name}', NULL, NULL, now(), 1);`;
      await client.query(withLedgerInsert(sql, insertSql));
      results.push({ name, status: 'applied' });
    } catch (err) {
      throw new Error(`${name}: ${err.message}`);
    } finally {
      await client.query('SELECT pg_advisory_unlock(hashtext($1))', [lockKey]);
    }
  }
} finally {
  await client.end();
}

console.log(JSON.stringify({ mode: dryRun ? 'dry-run' : 'apply', results }, null, 2));
if (!apply) console.log('\nDry run only. Re-run with --apply to execute.');
