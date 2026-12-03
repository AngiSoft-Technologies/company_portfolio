/**
 * Setting table access that is safe for scalar JSON values.
 *
 * The Prisma 8 `pg/jsonb@1` decoder throws on scalar JSON strings returned by
 * the driver ("Unexpected token 's', \"sandbox\" is not valid JSON"). Config
 * rows legitimately store scalar strings, so ORM `.all()` / `.create()` breaks
 * runtime config loading. Cast `value` to text and parse it here instead.
 * Values are always sent as valid JSON text with an explicit `::jsonb` cast.
 *
 * Test doubles expose only the ORM facade, so the helpers fall back to that
 * facade when the raw-SQL surface is absent. Production always uses raw SQL.
 */
import prisma from '../../db';
import { ts } from '../../prisma/db';

export interface SettingRow {
  key: string;
  value: unknown;
  updatedAt: string | null;
}

/** True when the connected Prisma facade exposes the raw SQL builder. */
function hasRawSql(): boolean {
  return Boolean((prisma as any).raw?.sql && (prisma as any).runtime?.().query);
}

function fromOrmRow(row: any): SettingRow {
  return {
    key: row.key,
    value: row.value,
    updatedAt: row.updatedAt ? String(row.updatedAt) : null,
  };
}

export async function listSettingRows(): Promise<SettingRow[]> {
  if (!hasRawSql()) {
    const rows = await prisma.orm.system.Setting.all();
    return rows.map(fromOrmRow);
  }

  const plan = prisma.raw.sql`
    SELECT "key", "value"::text AS "value", "updatedAt"::text AS "updatedAt"
    FROM system."Setting"`
    .returnsRow({
      key: prisma.sql.system.Setting.columns.key,
      value: prisma.sql.system.Setting.columns.key,
      updatedAt: prisma.sql.system.Setting.columns.key,
    })
    .build();
  const rows = (await prisma.runtime().query(plan)) as Array<{
    key: string;
    value: string;
    updatedAt: string | null;
  }>;
  return rows.map((row) => ({
    key: row.key,
    value: JSON.parse(row.value),
    updatedAt: row.updatedAt ?? null,
  }));
}

export async function getSettingRow(key: string): Promise<SettingRow | null> {
  if (!hasRawSql()) {
    const row = await prisma.orm.system.Setting.where({ key }).first();
    return row ? fromOrmRow(row) : null;
  }

  const plan = prisma.raw.sql`
    SELECT "key", "value"::text AS "value", "updatedAt"::text AS "updatedAt"
    FROM system."Setting" WHERE "key" = ${key}`
    .returnsRow({
      key: prisma.sql.system.Setting.columns.key,
      value: prisma.sql.system.Setting.columns.key,
      updatedAt: prisma.sql.system.Setting.columns.key,
    })
    .build();
  const rows = (await prisma.runtime().query(plan)) as Array<{
    key: string;
    value: string;
    updatedAt: string | null;
  }>;
  const row = rows[0];
  if (!row) return null;
  return {
    key: row.key,
    value: JSON.parse(row.value),
    updatedAt: row.updatedAt ?? null,
  };
}

/** Upsert a Setting row with a JSON-encoded value. Returns the stored row. */
export async function writeSettingRow(key: string, value: unknown): Promise<SettingRow> {
  if (!hasRawSql()) {
    const existing = await prisma.orm.system.Setting.where({ key }).first();
    if (existing) {
      const row = await prisma.orm.system.Setting.where({ key }).update({ value: value as any });
      return fromOrmRow(row);
    }
    const row = await prisma.orm.system.Setting.create({ key, value: value as any, updatedAt: ts() });
    return fromOrmRow(row);
  }

  const json = JSON.stringify(value);
  if (json === undefined) throw new Error(`Setting ${key} cannot be undefined`);
  const plan = prisma.raw.sql`
    INSERT INTO system."Setting" ("key", "value", "updatedAt")
    VALUES (${key}, ${json}::jsonb, ${ts()})
    ON CONFLICT ("key") DO UPDATE
      SET "value" = EXCLUDED."value", "updatedAt" = EXCLUDED."updatedAt"`
    .affectedCount()
    .build();
  await prisma.runtime().execute(plan);
  return { key, value, updatedAt: new Date().toISOString() };
}

export async function deleteSettingRow(key: string): Promise<void> {
  if (!hasRawSql()) {
    await prisma.orm.system.Setting.where({ key }).delete();
    return;
  }

  const plan = prisma.raw.sql`DELETE FROM system."Setting" WHERE "key" = ${key}`
    .affectedCount()
    .build();
  await prisma.runtime().execute(plan);
}
