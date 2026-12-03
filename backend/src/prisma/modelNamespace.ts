import type { Db } from '../db';
import contract from './contract.json';

/** Resolve a model's owning PostgreSQL namespace from the emitted contract. */
export function ormModel(prisma: Db, model: string): any {
  const root = (contract as any).roots?.[model];
  if (!root?.namespace) throw new Error(`Model ${model} is not present in the emitted Prisma contract`);
  const namespace = (prisma.orm as any)[root.namespace];
  if (!namespace?.[model]) throw new Error(`Model ${model} is not available in namespace ${root.namespace}`);
  return namespace[model];
}
