// Vercel Daemon entrypoint — the always-on worker runtime for the authoritative
// Vercel backend. It has no inbound application traffic; only a liveness port
// for Vercel's daemon probe.
//
// Scheduled one-shot sweeps also exist (api/cron/agent-sweep.mjs) as a safety
// net. Both paths use the same Redis leadership lock, so they cannot double-run
// an agent.

import { createServer } from 'node:http';
import { validateDatabaseConnection, disconnectDatabase } from './db';
import { loadRuntimeConfig } from './shared/services/runtimeConfig';
import { startEmailWorker } from './workers/emailWorker';
import { startFileProcessor } from './workers/fileProcessor';
import { startReconciliationWorker } from './workers/reconciliationWorker';
import { startProviderEventsWorker } from './workers/providerEventsWorker';
import { startMpesaStkRecoveryWorker } from './workers/mpesaStkRecovery';
import { startCommunicationsMailSync } from './workers/communicationsMailSync';
import { startCommunicationsScheduledSends } from './workers/communicationsScheduledSends';
import { startCommunicationsSlaMonitor } from './workers/communicationsSla';
import { startCommunicationsTokenRefresh } from './workers/communicationsTokenRefresh';
import { startCommunicationsWebhookRetry } from './workers/communicationsWebhookRetry';
import { startSlaMonitor } from './workers/slaMonitor';
import { startRenewalMonitor } from './workers/renewalMonitor';
import { startAttendanceDeriveMonitor } from './workers/attendanceDerive';
import { startAgentRuntime, stopAgentRuntime } from './workers/agentRuntime';
import { closeWorkers, getWorkers } from './queue';

const LIVENESS_PORT = Number.parseInt(process.env.LIVENESS_PORT || '1234', 10);
const monitorTimers: (NodeJS.Timeout | null)[] = [];
let ready = false;

async function bootstrap(): Promise<void> {
  const dbOk = await validateDatabaseConnection();
  if (!dbOk) {
    console.error('🚫 Cannot start Vercel daemon: database is unreachable');
    process.exit(1);
  }

  await loadRuntimeConfig(true);
  setInterval(() => void loadRuntimeConfig(true).catch(() => undefined), 30_000).unref();

  const starters: Array<[string, () => void]> = [
    ['email', () => { startEmailWorker(); }],
    ['file processor', () => { startFileProcessor(); }],
    ['reconciliation', () => { startReconciliationWorker(); }],
    ['provider events', () => { startProviderEventsWorker(); }],
    ['mpesa stk recovery', () => { startMpesaStkRecoveryWorker(); }],
    ['communications mail sync', () => { monitorTimers.push(startCommunicationsMailSync()); }],
    ['communications scheduled sends', () => { monitorTimers.push(startCommunicationsScheduledSends()); }],
    ['communications SLA', () => { monitorTimers.push(startCommunicationsSlaMonitor()); }],
    ['communications token refresh', () => { monitorTimers.push(startCommunicationsTokenRefresh()); }],
    ['communications webhook retry', () => { monitorTimers.push(startCommunicationsWebhookRetry()); }],
    ['sla monitor', () => { monitorTimers.push(startSlaMonitor()); }],
    ['renewal monitor', () => { monitorTimers.push(startRenewalMonitor()); }],
    ['attendance derive monitor', () => { monitorTimers.push(startAttendanceDeriveMonitor()); }],
    ['agent runtime', () => { startAgentRuntime(); }],
  ];

  for (const [label, start] of starters) {
    try {
      start();
      console.log(`✅ ${label} started`);
    } catch (err: any) {
      console.warn(`⚠️ ${label}:`, err.message);
    }
  }

  const server = createServer((req, res) => {
    if (req.url !== '/health') {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'not_found' }));
      return;
    }
    res.writeHead(ready ? 200 : 503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: ready, service: 'workers', workers: getWorkers() }));
  });
  server.listen(LIVENESS_PORT, '0.0.0.0', () => {
    ready = true;
    console.log(`🚀 Vercel worker daemon healthy on :${LIVENESS_PORT}`);
  });

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`\n📦 ${signal} received — shutting down Vercel daemon gracefully…`);
    ready = false;
    await stopAgentRuntime().catch(() => undefined);
    for (const timer of monitorTimers) if (timer) clearInterval(timer);
    await closeWorkers();
    await disconnectDatabase();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
  process.on('SIGINT', () => { void shutdown('SIGINT'); });
}

process.on('unhandledRejection', (reason: any) => {
  console.error('⚠️ Unhandled rejection (daemon continuing):', reason?.stack || reason?.message || reason);
});

bootstrap().catch((err) => {
  console.error('💥 Vercel daemon bootstrap failed:', err);
  process.exit(1);
});
