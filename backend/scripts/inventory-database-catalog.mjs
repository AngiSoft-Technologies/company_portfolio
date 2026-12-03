import 'dotenv/config';
import pg from 'pg';

const connectionString = (process.env.DATABASE_URL || process.env.NEON_DATABASE_URL || '')
  .trim()
  .replace(/^"([\s\S]*)"$/, '$1')
  .replace(/^'([\s\S]*)'$/, '$1');

if (!connectionString) {
  throw new Error('Set DATABASE_URL or NEON_DATABASE_URL before running the read-only catalog inventory.');
}

const client = new pg.Client({ connectionString, connectionTimeoutMillis: 12_000 });
const queries = {
  schemas: `SELECT nspname AS name, pg_get_userbyid(nspowner) AS owner
    FROM pg_namespace WHERE nspname NOT LIKE 'pg_%' AND nspname <> 'information_schema'
    ORDER BY nspname`,
  relations: `SELECT n.nspname AS schema, c.relname AS name,
      CASE c.relkind WHEN 'r' THEN 'table' WHEN 'p' THEN 'partitioned table'
        WHEN 'v' THEN 'view' WHEN 'm' THEN 'materialized view' WHEN 'f' THEN 'foreign table'
        ELSE c.relkind::text END AS kind,
      pg_get_userbyid(c.relowner) AS owner,
      CASE WHEN c.relkind IN ('r', 'p', 'm') THEN c.reltuples::bigint ELSE NULL END AS estimated_rows
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
      AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
    ORDER BY n.nspname, c.relname`,
  constraints: `SELECT n.nspname AS schema, t.relname AS table, c.conname AS name,
      c.contype AS type, pg_get_constraintdef(c.oid, true) AS definition,
      rn.nspname AS referenced_schema, rt.relname AS referenced_table
    FROM pg_constraint c JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    LEFT JOIN pg_class rt ON rt.oid = c.confrelid
    LEFT JOIN pg_namespace rn ON rn.oid = rt.relnamespace
    WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
    ORDER BY n.nspname, t.relname, c.conname`,
  indexes: `SELECT schemaname AS schema, tablename AS table, indexname AS name, indexdef AS definition
    FROM pg_indexes WHERE schemaname NOT LIKE 'pg_%' AND schemaname <> 'information_schema'
    ORDER BY schemaname, tablename, indexname`,
  routines: `SELECT n.nspname AS schema, p.proname AS name,
      CASE p.prokind WHEN 'p' THEN 'procedure' WHEN 'f' THEN 'function'
        WHEN 'a' THEN 'aggregate' WHEN 'w' THEN 'window function' END AS kind,
      pg_get_function_identity_arguments(p.oid) AS arguments,
      pg_get_function_result(p.oid) AS result_type,
      pg_get_userbyid(p.proowner) AS owner,
      l.lanname AS language, p.prosecdef AS security_definer,
      pg_get_functiondef(p.oid) AS definition
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_language l ON l.oid = p.prolang
    WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
      AND p.prokind IN ('f', 'p', 'w')
    ORDER BY n.nspname, p.proname, arguments`,
  triggers: `SELECT n.nspname AS schema, t.relname AS table, g.tgname AS name,
      pg_get_triggerdef(g.oid, true) AS definition, p.proname AS function_name,
      pg_get_userbyid(p.proowner) AS function_owner
    FROM pg_trigger g JOIN pg_class t ON t.oid = g.tgrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace JOIN pg_proc p ON p.oid = g.tgfoid
    WHERE NOT g.tgisinternal AND n.nspname NOT LIKE 'pg_%'
      AND n.nspname <> 'information_schema'
    ORDER BY n.nspname, t.relname, g.tgname`,
  extensions: `SELECT e.extname AS name, e.extversion AS version, n.nspname AS schema
    FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace ORDER BY e.extname`,
  migrationLedgers: `SELECT n.nspname AS schema, c.relname AS table
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relname IN ('_prisma_migrations', 'PrismaMigrations', 'marker')
    ORDER BY n.nspname, c.relname`,
};

try {
  await client.connect();
  await client.query('BEGIN READ ONLY');
  await client.query('SET LOCAL statement_timeout = 15000');
  const result = { capturedAt: new Date().toISOString(), database: {}, catalog: {} };
  const identity = await client.query(`SELECT current_database() AS database,
    current_user AS connected_as, inet_server_addr()::text AS server_address,
    current_setting('server_version') AS server_version`);
  result.database = identity.rows[0];
  for (const [key, sql] of Object.entries(queries)) {
    const { rows } = await client.query(sql);
    result.catalog[key] = rows;
  }
  const cronExists = await client.query(`SELECT to_regclass('cron.job') IS NOT NULL AS installed`);
  if (cronExists.rows[0].installed) {
    try {
      result.catalog.databaseSchedules = (await client.query(`SELECT jobid, schedule, command,
          nodename, nodeport, database, username, active
        FROM cron.job ORDER BY jobid`)).rows;
    } catch (error) {
      result.catalog.databaseSchedules = [];
      result.catalog.databaseSchedulesUnavailable = error.message;
    }
  } else {
    result.catalog.databaseSchedules = [];
  }
  await client.query('ROLLBACK');
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
} catch (error) {
  try { await client.query('ROLLBACK'); } catch {}
  throw error;
} finally {
  await client.end().catch(() => undefined);
}
