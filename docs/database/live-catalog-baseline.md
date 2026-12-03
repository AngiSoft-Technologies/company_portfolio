# Live Neon catalog baseline

Captured read-only on 2026-12-02 through Neon CLI `inspect db` using the authenticated Neon connection path. The project API reports the `angisoft` project and its primary `production` branch Ready, with the read-write endpoint active. Direct `pg` and `@neondatabase/serverless` connections from this workspace timed out; that was a workspace-to-endpoint networking/driver-path problem, not evidence that Neon was down. The CLI's PostgreSQL wire inspector successfully queried production.

## Target database

- Project: `angisoft` (`holy-band-32113416`)
- Branch: `production` (`br-raspy-morning-ahpup9i8`)
- Database: `neondb`
- PostgreSQL: `17.12 (82f091e)`
- Connection role used by the CLI: `neondb_owner`
- Read-write endpoint: active, `aws-us-east-1`

## Catalog totals

| Object | Count / state |
| --- | ---: |
| Application tables in `public` | 147 |
| Prisma migration ledger in `public` | 1 |
| Neon Auth tables in `neon_auth` | 9 |
| Prisma contract tables/sequences in `prisma_contract` | 3 tables, 1 sequence |
| Columns across inventoried relations | 2,495 |
| Constraints | 275 |
| Indexes | 523 |
| PostgreSQL enum types | 14 |
| Installed extensions | `plpgsql` only |
| User views / materialized views | 0 |
| User functions / procedures / window routines | 0 |
| Non-internal triggers | 0 |
| `pg_cron` | Not installed |

The 147 live application tables are still in `public`. No AngiSoft target namespace move or additive provider/document/job schema migration has reached this production branch. The `neon_auth` and `prisma_contract` schemas are platform/contract infrastructure and are not part of the target business-domain moves.

## Scope and limits

This catalog capture read schemas, relations, columns, defaults, constraints, indexes, routine metadata, triggers, enums, and extensions. It did not read business-row contents. It did not inspect PostgreSQL event triggers or external schedulers; there is no `pg_cron` extension, and external Vercel/worker schedules must be inventoried from their hosting configuration. Estimated row counts are not included in this summary. The target contract and ownership crosswalk are tracked separately in `backend/src/prisma/contract.prisma` and `docs/database-model-ownership.tsv`.

This is a point-in-time production baseline, not proof of any provider integration or dashboard workflow. Refresh it after each migration slice and compare relation counts, constraints, indexes, and data reconciliation before declaring a cutover complete.
