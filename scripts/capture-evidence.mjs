#!/usr/bin/env node
// Capture a release-gate output into a committed evidence bundle.
// See docs/release/EVIDENCE_STANDARD.md
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const get = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};

const required = ['id', 'title', 'command', 'output', 'signer', 'result'];
const missing = required.filter((name) => !get(name));
if (missing.length) {
  console.error(`Missing required arguments: ${missing.map((n) => `--${n}`).join(', ')}`);
  process.exit(2);
}

const id = get('id');
if (!/^[A-Za-z0-9._-]+$/.test(id)) {
  console.error('--id may only contain letters, digits, dot, underscore and hyphen');
  process.exit(2);
}
const result = get('result');
if (!['PASS', 'FAIL'].includes(result)) {
  console.error('--result must be PASS or FAIL');
  process.exit(2);
}
const output = get('output');
if (!existsSync(output)) {
  console.error(`Output file does not exist: ${output}`);
  process.exit(2);
}

const bundleDir = path.join(process.cwd(), 'docs', 'evidence', id);
mkdirSync(path.join(bundleDir, 'logs'), { recursive: true });
mkdirSync(path.join(bundleDir, 'artifacts'), { recursive: true });

const outputName = path.basename(output);
const copiedTo = path.join(bundleDir, 'logs', outputName);
copyFileSync(output, copiedTo);
const bytes = readFileSync(copiedTo);
const sha256 = createHash('sha256').update(bytes).digest('hex');

let gitCommit = 'unknown';
let gitBranch = 'unknown';
try {
  const { execFileSync } = await import('node:child_process');
  gitCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  gitBranch = execFileSync('git', ['branch', '--show-current'], { encoding: 'utf8' }).trim();
} catch {
  // Evidence can be captured outside a git checkout; record the limitation.
}

const manifest = {
  id,
  title: get('title'),
  createdAt: new Date().toISOString(),
  gitCommit,
  gitBranch,
  environment: get('environment') ?? 'unspecified',
  commands: [get('command')],
  outputs: [{ path: `logs/${outputName}`, sha256, bytes: bytes.length }],
  signer: get('signer'),
  decisionRef: get('decision') ?? 'none',
  result,
  notes: get('notes') ?? '',
};

const manifestPath = path.join(bundleDir, 'manifest.json');
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`Evidence bundle written: ${path.relative(process.cwd(), bundleDir)}`);
console.log(`Manifest: ${path.relative(process.cwd(), manifestPath)}`);
