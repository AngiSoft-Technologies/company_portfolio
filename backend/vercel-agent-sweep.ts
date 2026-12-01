// Vercel Schedule handler for the AI Workforce.
//
// The always-on Vercel Daemon is the primary worker runtime. This scheduled
// function is a stateless safety net (and the G10 smoke target): it runs one
// agent-runtime cycle under the same Redis leadership lock, so the daemon and
// this schedule can never double-run the same agents.

import { handleSchedule } from '@vercel/schedules';
import { runAgentRuntimeOnce } from './src/workers/agentRuntime';

export const POST = handleSchedule(async (metadata) => {
  const result = await runAgentRuntimeOnce();
  console.log(JSON.stringify({
    schedule: metadata.name,
    executionId: metadata.executionId,
    scheduledAt: metadata.scheduledAt.toISOString(),
    ...result,
  }));
});

export default POST;
