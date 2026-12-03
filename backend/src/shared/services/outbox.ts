import { randomUUID } from 'node:crypto';
import { databaseRoutinePool } from '../../db';
import type { Db } from '../../db';
import { ts } from '../../prisma/db';

export async function enqueueOutboxJob(prisma: Db, input: {
  jobType: string; dedupeKey: string; payload: Record<string, unknown>;
  availableAt?: string; maxAttempts?: number;
}) {
  const existing = await prisma.orm.system.OutboxJob.where({ dedupeKey: input.dedupeKey } as any).first().catch(() => null);
  if (existing) return { job: existing, reused: true };
  const now = ts();
  const job = await prisma.orm.system.OutboxJob.create({
    id: randomUUID(), jobType: input.jobType, dedupeKey: input.dedupeKey,
    payload: input.payload as any, status: 'QUEUED', attempts: 0,
    maxAttempts: input.maxAttempts ?? 10, availableAt: input.availableAt ?? now,
    leaseOwner: null, leaseExpiresAt: null, lastError: null,
    createdAt: now, updatedAt: now, completedAt: null,
  } as any);
  return { job, reused: false };
}

export async function claimOutboxJobs(owner: string, limit = 20) {
  const result = await databaseRoutinePool.query(
    'SELECT * FROM system.claim_outbox_jobs($1, $2, $3)',
    [owner, Math.min(Math.max(limit, 1), 100), 120],
  );
  return result.rows as Array<Record<string, any>>;
}
