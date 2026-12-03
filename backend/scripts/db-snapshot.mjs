#!/usr/bin/env node
/**
 * Read-only database snapshot for cutover rehearsals.
 * Dumps per-schema/per-table exact row counts, the Prisma migration ledger,
 * and contract-model coverage to JSON.
 *
 * Usage: DATABASE_URL=... node /tmp/opencode/db-snapshot.mjs /tmp/opencode/pre.json
 */
import { writeFileSync, readFileSync } from 'node:fs';
import pg from 'pg';

const out = process.argv[2];
if (!out) { console.error('output path required'); process.exit(2); }
const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL required'); process.exit(2); }

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();
try {
  const schemas = (await client.query(`
    SELECT table_schema, count(*)::int AS tables
    FROM information_schema.tables
    WHERE table_schema NOT IN ('pg_catalog','information_schema')
    GROUP BY 1 ORDER BY 1
  `)).rows;

  const tables = (await client.query(`
    SELECT table_schema, table_name
    FROM information_schema.tables
    WHERE table_type = 'BASE TABLE'
      AND table_schema NOT IN ('pg_catalog','information_schema','prisma_contract','neon_auth')
    ORDER BY 1,2
  `)).rows;

  const counts = {};
  for (const { table_schema, table_name } of tables) {
    const ident = `"${table_schema.replace(/"/g, '""')}"."${table_name.replace(/"/g, '""')}"`;
    try {
      const r = await client.query(`SELECT count(*)::bigint AS c FROM ${ident}`);
      counts[`${table_schema}.${table_name}`] = Number(r.rows[0].c);
    } catch (err) {
      counts[`${table_schema}.${table_name}`] = `ERROR: ${err.message}`;
    }
  }

  const ledger = (await client.query(`
    SELECT migration_name, checksum, finished_at IS NOT NULL AS finished, rolled_back_at IS NOT NULL AS rolled_back
    FROM "_prisma_migrations" ORDER BY started_at
  `)).rows;

  const extensions = (await client.query(`
    SELECT extname FROM pg_extension ORDER BY 1
  `)).rows.map((r) => r.extname);

  const routines = (await client.query(`
    SELECT n.nspname AS schema, count(*)::int AS routines
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname NOT IN ('pg_catalog','information_schema')
    GROUP BY 1 ORDER BY 1
  `)).rows;

  const views = (await client.query(`
    SELECT table_schema, count(*)::int AS views
    FROM information_schema.views
    WHERE table_schema NOT IN ('pg_catalog','information_schema')
    GROUP BY 1 ORDER BY 1
  `)).rows;

  const contract = JSON.parse(readFileSync('src/prisma/contract.json', 'utf8'));
  const roots = contract.roots ?? {};
  const modelNamespaces = {};
  for (const [model, meta] of Object.entries(roots)) {
    if (!meta?.namespace) continue;
    (modelNamespaces[meta.namespace] ??= []).push(model);
  }
  const present = new Set(Object.keys(counts));
  const missing = [];
  const extra = [];
  for (const [ns, models] of Object.entries(modelNamespaces)) {
    if (ns === 'public' || ns === 'prisma_contract') continue;
    for (const model of models) {
      if (!present.has(`${ns}.${model}`)) missing.push(`${ns}.${model}`);
    }
  }

  writeFileSync(out, JSON.stringify({
    capturedAt: new Date().toISOString(),
    schemas,
    counts,
    ledger,
    extensions,
    routines,
    views,
    contract: {
      models: Object.keys(roots).length,
      namespaces: Object.keys(modelNamespaces).length,
      missing: missing.sort(),
      extra: extra.sort(),
    },
  }, null, 2));
  console.log(`wrote ${out}: ${tables.length} tables, ${Object.keys(roots).length} contract models, ${missing.length} missing`);
} finally {
  await client.end();
}
