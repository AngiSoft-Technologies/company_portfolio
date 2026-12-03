import { handleSchedule } from '@vercel/schedules';
import { databaseRoutinePool } from './src/db';

// 15-minute safety refresh keeps warehouse projections current when the
// always-on worker is paused or redeployed. The SQL advisory lock prevents
// overlap with the authenticated manual refresh endpoint.
export const POST = handleSchedule(async (metadata) => {
  const result = await databaseRoutinePool.query(
    'SELECT warehouse.refresh_enterprise(current_date) AS result',
  );
  const refresh = result.rows[0]?.result;
  const payrollResult = await databaseRoutinePool.query(
    'SELECT warehouse.refresh_payroll_facts() AS result',
  );
  const payrollRefresh = payrollResult.rows[0]?.result;
  if (payrollRefresh?.status !== 'succeeded' && payrollRefresh?.status !== 'skipped') {
    throw new Error('Payroll warehouse refresh failed: ' + JSON.stringify(payrollRefresh));
  }
  console.info(JSON.stringify({
    schedule: metadata.name,
    executionId: metadata.executionId,
    scheduledAt: metadata.scheduledAt.toISOString(),
    refresh,
    payrollRefresh,
  }));
  if (refresh?.status !== 'succeeded' && refresh?.status !== 'skipped') {
    throw new Error('Enterprise warehouse refresh failed: ' + JSON.stringify(refresh));
  }
  if (refresh.status === 'succeeded') {
    await databaseRoutinePool.query(
      'REFRESH MATERIALIZED VIEW CONCURRENTLY analytics.meta_post_daily_performance',
    );
  }
});

export default POST;
