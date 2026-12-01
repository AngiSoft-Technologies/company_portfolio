// Vercel serverless entry. Bundled to api/index.mjs (ESM) by
// `npm run build:vercel` — the Prisma 8 packages are ESM-only, so the
// function must run as ESM rather than the CJS output of `tsc`.
//
// D5: the long-running processes are re-platformed separately, not omitted:
//   - Socket.IO → api/socket-io.mjs (dedicated WebSocket function)
//   - agent sweep → api/cron/agent-sweep.mjs (Vercel Schedule, per minute)
//   - workers/agent runtime → src/vercelDaemon.ts (Vercel Daemon in iad1)
// This file deliberately does not import src/index.ts, which would start all
// of them inside a short-lived request function.
import app from './src/app';

export default app;
