import { Router } from 'express';
import { z } from 'zod';
import { databaseRoutinePool } from '../../../db';
import { requireAuth } from '../../../shared/middleware/auth';
import { requireAccess } from '../../../shared/middleware/roles';

const rangeSchema = z.object({
  from: z.string().date().optional(),
  to: z.string().date().optional(),
});

function dateRange(query: unknown) {
  const parsed = rangeSchema.parse(query);
  const to = parsed.to ?? new Date().toISOString().slice(0, 10);
  const from = parsed.from ?? new Date(Date.now() - 29 * 86_400_000).toISOString().slice(0, 10);
  if (from > to) throw new Error('from must be on or before to');
  return { from, to };
}

export default function warehouseRouter() {
  const router = Router();
  const canRead = [requireAuth, requireAccess('analytics.executive_dashboard', ['ADMIN'])];

  router.post('/refresh', requireAuth, requireAccess('analytics.executive_dashboard', ['ADMIN']), async (_req, res, next) => {
    try {
      const result = await databaseRoutinePool.query(
        'SELECT warehouse.refresh_enterprise(current_date) AS result',
      );
      const refresh = result.rows[0]?.result;
      if (refresh?.status !== 'succeeded' && refresh?.status !== 'skipped') {
        res.status(503).json({ error: 'Warehouse refresh failed', refresh });
        return;
      }
      const payrollResult = await databaseRoutinePool.query(
        'SELECT warehouse.refresh_payroll_facts() AS result',
      );
      const payrollRefresh = payrollResult.rows[0]?.result;
      if (payrollRefresh?.status !== 'succeeded' && payrollRefresh?.status !== 'skipped') {
        res.status(503).json({ error: 'Payroll warehouse refresh failed', refresh, payrollRefresh });
        return;
      }
      if (refresh.status === 'succeeded') {
        await databaseRoutinePool.query(
          'REFRESH MATERIALIZED VIEW CONCURRENTLY analytics.meta_post_daily_performance',
        );
      }
      res.json({ ...refresh, payrollRefresh, socialAggregateRefreshed: refresh.status === 'succeeded' });
    } catch (error) { next(error); }
  });

  router.get('/overview', ...canRead, async (req, res, next) => {
    try {
      const { from, to } = dateRange(req.query);
      const [finance, sales, projects, invoices, workforce, people, content, clients, communication, traffic, security, loads] = await Promise.all([
        databaseRoutinePool.query(
          `SELECT "currencyCode", count(*)::bigint AS transactions, sum("grossAmount") AS gross, sum("netAmount") AS net
           FROM warehouse."FactFinanceTransaction" f JOIN warehouse."DimDate" d ON d."dateKey"=f."dateKey"
           WHERE d."calendarDate" BETWEEN $1::date AND $2::date GROUP BY "currencyCode" ORDER BY "currencyCode"`, [from, to]),
        databaseRoutinePool.query(
          `SELECT stage, status, count(*)::bigint AS opportunities, sum(coalesce("expectedAmount",0)) AS expected,
             sum(coalesce("expectedAmount",0)*coalesce("probabilityPct",0)/100) AS weighted
           FROM analytics.vw_sales_pipeline_daily WHERE "calendarDate" BETWEEN $1::date AND $2::date GROUP BY stage,status ORDER BY stage`, [from, to]),
        databaseRoutinePool.query(
          `SELECT status, sum(project_count)::bigint AS projects, sum(at_risk_count)::bigint AS at_risk,
             sum(overdue_count)::bigint AS overdue, avg(average_completion_pct) AS completion
           FROM analytics.vw_project_health_daily WHERE "calendarDate" BETWEEN $1::date AND $2::date GROUP BY status ORDER BY status`, [from, to]),
        databaseRoutinePool.query(
          `SELECT status, "currencyCode", count(*)::bigint AS invoices, sum("balanceDue") AS balance_due,
             count(*) FILTER (WHERE "daysOverdue">0)::bigint AS overdue
           FROM warehouse."FactInvoiceSnapshot" f JOIN warehouse."DimDate" d ON d."dateKey"=f."snapshotDateKey"
           WHERE d."calendarDate" BETWEEN $1::date AND $2::date GROUP BY status,"currencyCode" ORDER BY status,"currencyCode"`, [from, to]),
        databaseRoutinePool.query(
          `SELECT d."calendarDate", count(DISTINCT f."actorKey")::bigint AS active_workers,
             sum(f."workedMinutes")::bigint AS worked_minutes, sum(f."completedWorkItems")::bigint AS completed_work
           FROM warehouse."FactWorkforceDaily" f JOIN warehouse."DimDate" d ON d."dateKey"=f."dateKey"
           WHERE d."calendarDate" BETWEEN $1::date AND $2::date GROUP BY d."calendarDate" ORDER BY d."calendarDate"`, [from, to]),
        databaseRoutinePool.query(
          `SELECT "calendarDate","organizationKey","activeEmployeeCount","presentEmployeeCount","absentEmployeeCount",
             "approvedLeaveCount","pendingLeaveCount","openRequisitionCount"
           FROM analytics.vw_people_daily WHERE "calendarDate" BETWEEN $1::date AND $2::date
           ORDER BY "calendarDate","organizationKey"`, [from, to]),
        databaseRoutinePool.query(
          `SELECT "calendarDate","organizationKey","contentType","totalItems","publishedItems","draftItems","lifetimeViews","lifetimeLikes"
           FROM analytics.vw_content_daily WHERE "calendarDate" BETWEEN $1::date AND $2::date
           ORDER BY "calendarDate","contentType"`, [from, to]),
        databaseRoutinePool.query(
          `SELECT "clientId","clientName","createdAt","bookingCount","projectCount","openProjectCount",
             "overdueInvoiceCount","outstandingBalance","openTicketCount","lastActivityAt"
           FROM analytics.vw_client_health WHERE "lastActivityAt" BETWEEN $1::date AND ($2::date + interval '1 day')
           ORDER BY "overdueInvoiceCount" DESC,"openTicketCount" DESC,"lastActivityAt" DESC LIMIT 100`, [from, to]),
        databaseRoutinePool.query(
          `SELECT d."calendarDate", f.channel, f.direction, f."deliveryStatus", count(*)::bigint AS messages
           FROM warehouse."FactCommunicationDelivery" f JOIN warehouse."DimDate" d ON d."dateKey"=f."dateKey"
           WHERE d."calendarDate" BETWEEN $1::date AND $2::date GROUP BY d."calendarDate",f.channel,f.direction,f."deliveryStatus"
           ORDER BY d."calendarDate",f.channel`, [from, to]),
        databaseRoutinePool.query(
          `SELECT d."calendarDate", sum(f."viewCount")::bigint AS views, sum(f."sessionCount")::bigint AS sessions
           FROM warehouse."FactWebTrafficDaily" f JOIN warehouse."DimDate" d ON d."dateKey"=f."dateKey"
           WHERE d."calendarDate" BETWEEN $1::date AND $2::date GROUP BY d."calendarDate" ORDER BY d."calendarDate"`, [from, to]),
        databaseRoutinePool.query(
          `SELECT d."calendarDate", f.action, f.entity, sum(f."eventCount")::bigint AS events
           FROM warehouse."FactSecurityDaily" f JOIN warehouse."DimDate" d ON d."dateKey"=f."dateKey"
           WHERE d."calendarDate" BETWEEN $1::date AND $2::date GROUP BY d."calendarDate",f.action,f.entity ORDER BY d."calendarDate"`, [from, to]),
        databaseRoutinePool.query(
          `SELECT * FROM analytics.vw_enterprise_refresh_freshness ORDER BY "startedAt" DESC LIMIT 100`),
      ]);
      const payroll = await databaseRoutinePool.query(
        `SELECT * FROM analytics.vw_payroll_period_summary
         WHERE "periodStart" BETWEEN $1::date AND $2::date
         ORDER BY "periodStart",status,"currencyCode"`, [from, to]);
      res.json({ period: { from, to }, finance: finance.rows, sales: sales.rows, projects: projects.rows,
        invoices: invoices.rows, workforce: workforce.rows, people: people.rows, content: content.rows, clients: clients.rows, communications: communication.rows,
        payroll: payroll.rows, webTraffic: traffic.rows, security: security.rows, loads: loads.rows });
    } catch (error) { next(error); }
  });

  router.get('/meta-performance', ...canRead, async (req, res, next) => {
    try {
      const { from, to } = dateRange(req.query);
      const result = await databaseRoutinePool.query(
        `SELECT d."calendarDate", f.network, f."postId", f.impressions, f.reach, f.likes, f.comments, f.shares, f.saves, f.clicks
         FROM warehouse."FactMetaPostPerformance" f JOIN warehouse."DimDate" d ON d."dateKey"=f."dateKey"
         WHERE d."calendarDate" BETWEEN $1::date AND $2::date ORDER BY d."calendarDate" DESC, f.impressions DESC LIMIT 1000`, [from, to]);
      res.json({ period: { from, to }, rows: result.rows });
    } catch (error) { next(error); }
  });

  return router;
}
