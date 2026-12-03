BEGIN;

CREATE TABLE warehouse."FactPayrollPayslip" (
  id text PRIMARY KEY,
  "sourcePayslipId" text NOT NULL UNIQUE,
  "dateKey" integer NOT NULL REFERENCES warehouse."DimDate"("dateKey"),
  "organizationKey" text REFERENCES warehouse."DimOrganization"("organizationKey"),
  "actorKey" text REFERENCES warehouse."DimActor"("actorKey"),
  "payrollRunId" text,
  status text NOT NULL,
  "currencyCode" text NOT NULL,
  "grossAmount" numeric(20,6) NOT NULL,
  "deductionAmount" numeric(20,6) NOT NULL,
  "netAmount" numeric(20,6) NOT NULL,
  "loadBatchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id),
  "recordedAt" timestamp(3) NOT NULL DEFAULT now(),
  CONSTRAINT "FactPayrollPayslip_currency_check" CHECK ("currencyCode" ~ '^[A-Z]{3}$'),
  CONSTRAINT "FactPayrollPayslip_amounts_check" CHECK ("grossAmount" >= 0 AND "deductionAmount" >= 0 AND "netAmount" >= 0)
);
CREATE INDEX "FactPayrollPayslip_period_status_idx" ON warehouse."FactPayrollPayslip" ("dateKey","organizationKey",status);
CREATE INDEX "FactPayrollPayslip_actor_period_idx" ON warehouse."FactPayrollPayslip" ("actorKey","dateKey");

CREATE TABLE warehouse."FactPayrollLineItem" (
  id text PRIMARY KEY,
  "sourceLineItemId" text NOT NULL UNIQUE,
  "sourcePayslipId" text NOT NULL,
  "dateKey" integer NOT NULL REFERENCES warehouse."DimDate"("dateKey"),
  "organizationKey" text REFERENCES warehouse."DimOrganization"("organizationKey"),
  "actorKey" text REFERENCES warehouse."DimActor"("actorKey"),
  kind text NOT NULL,
  code text,
  statutory boolean NOT NULL,
  "currencyCode" text NOT NULL,
  amount numeric(20,6) NOT NULL,
  "loadBatchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id),
  "recordedAt" timestamp(3) NOT NULL DEFAULT now(),
  CONSTRAINT "FactPayrollLineItem_kind_check" CHECK (kind IN ('EARNING','DEDUCTION')),
  CONSTRAINT "FactPayrollLineItem_currency_check" CHECK ("currencyCode" ~ '^[A-Z]{3}$'),
  CONSTRAINT "FactPayrollLineItem_amount_check" CHECK (amount >= 0)
);
CREATE INDEX "FactPayrollLineItem_reporting_idx" ON warehouse."FactPayrollLineItem" ("dateKey","organizationKey",kind,statutory);
CREATE INDEX "FactPayrollLineItem_payslip_kind_idx" ON warehouse."FactPayrollLineItem" ("sourcePayslipId",kind);

CREATE OR REPLACE FUNCTION warehouse.refresh_payroll_facts()
RETURNS jsonb
LANGUAGE plpgsql
AS $$
DECLARE
  v_batch text := 'payroll:'||gen_random_uuid()::text;
  v_read bigint := 0;
  v_written bigint := 0;
  v_count bigint := 0;
  v_started timestamptz := clock_timestamp();
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('angisoft:warehouse:payroll-refresh')) THEN
    RETURN jsonb_build_object('status','skipped','reason','refresh already running');
  END IF;

  INSERT INTO warehouse."LoadBatch" (id,"subjectArea","sourceSystem",status,"startedAt")
  VALUES (v_batch,'PAYROLL','AngiSoft HR','RUNNING',v_started);

  SELECT count(*) INTO v_read FROM people."Payslip";
  INSERT INTO warehouse."FactPayrollPayslip"
    (id,"sourcePayslipId","dateKey","organizationKey","actorKey","payrollRunId",status,"currencyCode","grossAmount","deductionAmount","netAmount","loadBatchId")
  SELECT 'payroll-payslip:'||p.id,p.id,to_char(to_date(p.period||'-01','YYYY-MM-DD'),'YYYYMMDD')::integer,
         'org:angisoft-technologies',a."actorKey",p."payrollRunId",p.status,upper(p.currency),p."grossAmount",
         coalesce(lines.total,0),p."netAmount",v_batch
  FROM people."Payslip" p
  JOIN warehouse."DimDate" d ON d."calendarDate"=to_date(p.period||'-01','YYYY-MM-DD')
  LEFT JOIN warehouse."DimActor" a ON a."sourceActorId"=p."employeeId" AND a."actorType"='EMPLOYEE' AND a."isCurrent"
  LEFT JOIN LATERAL (
    SELECT sum(li.amount) AS total FROM people."PayslipLineItem" li
    WHERE li."payslipId"=p.id AND li.kind='DEDUCTION'
  ) lines ON true
  ON CONFLICT ("sourcePayslipId") DO UPDATE SET
    "dateKey"=excluded."dateKey","organizationKey"=excluded."organizationKey","actorKey"=excluded."actorKey",
    "payrollRunId"=excluded."payrollRunId",status=excluded.status,"currencyCode"=excluded."currencyCode",
    "grossAmount"=excluded."grossAmount","deductionAmount"=excluded."deductionAmount","netAmount"=excluded."netAmount",
    "loadBatchId"=excluded."loadBatchId","recordedAt"=clock_timestamp();
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_written := v_written + v_count;

  SELECT v_read+count(*) INTO v_read FROM people."PayslipLineItem";
  INSERT INTO warehouse."FactPayrollLineItem"
    (id,"sourceLineItemId","sourcePayslipId","dateKey","organizationKey","actorKey",kind,code,statutory,"currencyCode",amount,"loadBatchId")
  SELECT 'payroll-line:'||li.id,li.id,p.id,to_char(to_date(p.period||'-01','YYYY-MM-DD'),'YYYYMMDD')::integer,
         'org:angisoft-technologies',a."actorKey",li.kind,li.code,li.statutory,upper(p.currency),li.amount,v_batch
  FROM people."PayslipLineItem" li
  JOIN people."Payslip" p ON p.id=li."payslipId"
  JOIN warehouse."DimDate" d ON d."calendarDate"=to_date(p.period||'-01','YYYY-MM-DD')
  LEFT JOIN warehouse."DimActor" a ON a."sourceActorId"=p."employeeId" AND a."actorType"='EMPLOYEE' AND a."isCurrent"
  ON CONFLICT ("sourceLineItemId") DO UPDATE SET
    "sourcePayslipId"=excluded."sourcePayslipId","dateKey"=excluded."dateKey","organizationKey"=excluded."organizationKey",
    "actorKey"=excluded."actorKey",kind=excluded.kind,code=excluded.code,statutory=excluded.statutory,
    "currencyCode"=excluded."currencyCode",amount=excluded.amount,
    "loadBatchId"=excluded."loadBatchId","recordedAt"=clock_timestamp();
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_written := v_written + v_count;

  UPDATE warehouse."LoadBatch" SET status='SUCCEEDED',"completedAt"=clock_timestamp(),"rowsRead"=v_read,"rowsUpserted"=v_written WHERE id=v_batch;
  RETURN jsonb_build_object('status','succeeded','batchId',v_batch,'rowsRead',v_read,'rowsUpserted',v_written,
    'durationMs',round(extract(epoch FROM (clock_timestamp()-v_started))*1000));
EXCEPTION WHEN OTHERS THEN
  UPDATE warehouse."LoadBatch" SET status='FAILED',"completedAt"=clock_timestamp(),"errorCode"=SQLSTATE,"errorMessage"=left(SQLERRM,2000) WHERE id=v_batch;
  RETURN jsonb_build_object('status','failed','batchId',v_batch,'sqlState',SQLSTATE,'error',left(SQLERRM,2000));
END;
$$;

CREATE OR REPLACE VIEW analytics.vw_payroll_period_summary AS
SELECT d."calendarDate" AS "periodStart",p."organizationKey",p.status,p."currencyCode",
       count(*)::bigint AS payslips,sum(p."grossAmount") AS "grossAmount",
       sum(p."deductionAmount") AS "deductionAmount",sum(p."netAmount") AS "netAmount"
FROM warehouse."FactPayrollPayslip" p
JOIN warehouse."DimDate" d ON d."dateKey"=p."dateKey"
GROUP BY d."calendarDate",p."organizationKey",p.status,p."currencyCode";

COMMIT;
