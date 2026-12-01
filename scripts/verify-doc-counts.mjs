#!/usr/bin/env node
// Drift guard for the brittle numbers quoted across operational docs.
// Run with `pnpm verify:docs`. A mismatch fails the build.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const count = (text, re) => (text.match(re) ?? []).length;

const permissionCount = (text) => {
  const match = text.match(
    /export const PERMISSIONS: PermissionDefinition\[\] = \[([\s\S]*?)\n\];/,
  );
  if (!match) return -1;
  return count(match[1], /\{ key: '([^']+)'/g);
};

const checks = [
  {
    label: 'Prisma contract models',
    file: 'backend/src/prisma/contract.prisma',
    expected: 148,
    actual: (t) => count(t, /^\s*model\s+\w+/gm),
  },
  {
    label: '/v1 route mounts',
    file: 'backend/src/app.ts',
    expected: 100,
    actual: (t) => count(t, /app\.use\('\/v1/g),
  },
  {
    label: 'all app.use mounts (incl. /health)',
    file: 'backend/src/app.ts',
    expected: 101,
    actual: (t) => count(t, /app\.use\('\//g),
  },
  {
    label: 'admin routes',
    file: 'frontend/admin/src/app.tsx',
    expected: 86,
    actual: (t) => count(t, /<Route path=/g),
  },
  {
    label: 'web routes',
    file: 'frontend/web/src/router/routes.tsx',
    expected: 41,
    actual: (t) => count(t, /<Route path=/g),
  },
  {
    label: 'permission registry keys',
    file: 'backend/src/modules/identity/services/permissionRegistry.ts',
    expected: 213,
    actual: permissionCount,
  },
];

const results = checks.map((check) => {
  const text = read(check.file);
  const actual = check.actual(text);
  return { ...check, actual, ok: actual === check.expected };
});

// Dist artefacts only exist after a build; check when present.
const sitemapPath = 'frontend/web/dist/sitemap.xml';
if (existsSync(path.join(root, sitemapPath))) {
  results.push({
    label: 'sitemap <loc> entries',
    file: sitemapPath,
    expected: 19,
    actual: count(read(sitemapPath), /<loc>/g),
    ok: count(read(sitemapPath), /<loc>/g) === 19,
  });
}

const robotsPath = 'frontend/web/public/robots.txt';
results.push({
  label: 'robots sitemap host',
  file: robotsPath,
  expected: 'https://www.angisoft.co.ke/sitemap.xml',
  actual: (read(robotsPath).match(/^Sitemap:\s*(\S+)/m) ?? [])[1] ?? 'missing',
});

for (const r of results) {
  const ok = r.ok ?? r.actual === r.expected;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${r.label.padEnd(34)} expected=${r.expected} actual=${r.actual}`);
}

const failures = results.filter((r) => !(r.ok ?? r.actual === r.expected));
if (failures.length) {
  console.error(`\n${failures.length} documentation drift check(s) failed. Update docs or code intentionally.`);
  process.exit(1);
}
console.log('\nAll documentation count checks passed.');
