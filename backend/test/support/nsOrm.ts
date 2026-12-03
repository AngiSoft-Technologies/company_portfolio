/**
 * Build a Prisma-8-shaped ORM double from a flat `{ Model: impl }` map.
 *
 * Unit tests declare model doubles by name (`Employee`, `Setting`, ...). After
 * the namespace restructure the production client exposes them under their own
 * PostgreSQL namespace (`prisma.orm.identity.Employee`,
 * `prisma.orm.system.Setting`). This helper places each double under the
 * namespace the emitted contract assigns it, so tests do not have to track the
 * schema layout.
 *
 * Reads that target a namespace absent from the map fall back to the flat map.
 * That keeps a double resolvable as models move between schemas; a genuinely
 * undefined model still throws at the property read, as the real client would.
 */
import contract from '../../src/prisma/contract.json';

const roots = ((contract as any).roots ?? {}) as Record<string, { namespace?: string }>;

export function nsOrm(models: Record<string, any>): any {
  const byNamespace: Record<string, Record<string, any>> = {};
  for (const [model, impl] of Object.entries(models)) {
    const namespace = roots[model]?.namespace ?? 'public';
    (byNamespace[namespace] ??= {})[model] = impl;
  }
  return new Proxy(byNamespace, {
    get(target, prop) {
      if (typeof prop === 'symbol') return undefined;
      if (prop in target) return target[prop];
      return models;
    },
  });
}
