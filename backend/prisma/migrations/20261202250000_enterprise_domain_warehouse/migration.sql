BEGIN;

ALTER TABLE identity."Employee" ADD COLUMN "isActive" boolean NOT NULL DEFAULT true;
CREATE INDEX "Employee_active_role_idx" ON identity."Employee" ("isActive",role);

ALTER TABLE documents."GeneratedDocument" ALTER COLUMN "sourceId" DROP NOT NULL;
ALTER TABLE documents."GeneratedDocument"
  ADD CONSTRAINT "GeneratedDocument_business_source_check"
  CHECK (upper("sourceDomain") NOT IN ('INVOICE','CONTRACT','NDA','RECEIPT') OR "sourceId" IS NOT NULL);

-- Department-wide daily snapshots extend the first operational warehouse pass
-- with people and content operations without copying business source tables.
CREATE TABLE warehouse."FactPeopleSnapshot" (
  id text PRIMARY KEY,
  "snapshotDateKey" integer NOT NULL REFERENCES warehouse."DimDate"("dateKey"),
  "organizationKey" text NOT NULL REFERENCES warehouse."DimOrganization"("organizationKey"),
  "activeEmployeeCount" integer NOT NULL DEFAULT 0,
  "presentEmployeeCount" integer NOT NULL DEFAULT 0,
  "absentEmployeeCount" integer NOT NULL DEFAULT 0,
  "approvedLeaveCount" integer NOT NULL DEFAULT 0,
  "pendingLeaveCount" integer NOT NULL DEFAULT 0,
  "openRequisitionCount" integer NOT NULL DEFAULT 0,
  "loadBatchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id),
  CONSTRAINT "FactPeopleSnapshot_nonnegative_check" CHECK (
    "activeEmployeeCount" >= 0 AND "presentEmployeeCount" >= 0 AND "absentEmployeeCount" >= 0 AND
    "approvedLeaveCount" >= 0 AND "pendingLeaveCount" >= 0 AND "openRequisitionCount" >= 0
  )
);
CREATE UNIQUE INDEX "FactPeopleSnapshot_grain_key"
  ON warehouse."FactPeopleSnapshot" ("snapshotDateKey","organizationKey");
CREATE INDEX "FactPeopleSnapshot_date_active_idx"
  ON warehouse."FactPeopleSnapshot" ("snapshotDateKey","activeEmployeeCount");

CREATE TABLE warehouse."FactContentSnapshot" (
  id text PRIMARY KEY,
  "snapshotDateKey" integer NOT NULL REFERENCES warehouse."DimDate"("dateKey"),
  "organizationKey" text NOT NULL REFERENCES warehouse."DimOrganization"("organizationKey"),
  "contentType" text NOT NULL,
  "totalItems" integer NOT NULL DEFAULT 0,
  "publishedItems" integer NOT NULL DEFAULT 0,
  "draftItems" integer NOT NULL DEFAULT 0,
  "lifetimeViews" bigint NOT NULL DEFAULT 0,
  "lifetimeLikes" bigint NOT NULL DEFAULT 0,
  "loadBatchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id),
  CONSTRAINT "FactContentSnapshot_content_type_check" CHECK ("contentType" <> ''),
  CONSTRAINT "FactContentSnapshot_nonnegative_check" CHECK (
    "totalItems" >= 0 AND "publishedItems" >= 0 AND "draftItems" >= 0 AND
    "lifetimeViews" >= 0 AND "lifetimeLikes" >= 0
  )
);
CREATE UNIQUE INDEX "FactContentSnapshot_grain_key"
  ON warehouse."FactContentSnapshot" ("snapshotDateKey","organizationKey","contentType");
CREATE INDEX "FactContentSnapshot_type_published_idx"
  ON warehouse."FactContentSnapshot" ("snapshotDateKey","contentType","publishedItems");

CREATE INDEX IF NOT EXISTS "BlogPost_created_published_idx" ON content."BlogPost" ("createdAt",published);
CREATE INDEX IF NOT EXISTS "StaffBlog_created_published_idx" ON content."StaffBlog" ("createdAt",published);
CREATE INDEX IF NOT EXISTS "ContentCalendarEntry_status_schedule_idx" ON content."ContentCalendarEntry" (status,"scheduledAt");
CREATE INDEX IF NOT EXISTS "ContentBrief_status_created_idx" ON content."ContentBrief" (status,"createdAt");
CREATE INDEX IF NOT EXISTS "AssetLibraryItem_status_created_idx" ON content."AssetLibraryItem" (status,"createdAt");
CREATE INDEX IF NOT EXISTS "LeaveRequest_status_dates_idx" ON people."LeaveRequest" (status,"startDate","endDate");
CREATE INDEX IF NOT EXISTS "JobRequisition_status_department_idx" ON people."JobRequisition" (status,department);

CREATE OR REPLACE FUNCTION warehouse.refresh_enterprise_domain_facts(p_as_of date, p_batch_id text)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE
  v_rows bigint := 0;
  v_count bigint;
  v_date_key integer := to_char(p_as_of,'YYYYMMDD')::integer;
BEGIN
  WITH attendance AS (
    SELECT a."employeeId",
      bool_or(lower(a.status) IN ('present','late','remote')) AS is_present,
      bool_or(lower(a.status) IN ('absent','missing')) AS is_absent
    FROM people."AttendanceRecord" a
    WHERE a."workDate"::date=p_as_of
    GROUP BY a."employeeId"
  ), leave_counts AS (
    SELECT l."employeeId",
      bool_or(lower(l.status) IN ('approved','accepted')) AS approved_leave,
      bool_or(lower(l.status) IN ('pending','submitted')) AS pending_leave
    FROM people."LeaveRequest" l
    WHERE l."startDate"::date<=p_as_of AND l."endDate"::date>=p_as_of
    GROUP BY l."employeeId"
  ), assignment AS (
    SELECT DISTINCT ON (a."employeeId") a.*
    FROM organization."EmployeeOrgAssignment" a
    WHERE a."validFrom"::date<=p_as_of AND (a."validTo" IS NULL OR a."validTo"::date>p_as_of)
    ORDER BY a."employeeId",a."isPrimary" DESC,a."validFrom" DESC
  ), people_by_scope AS (
    SELECT warehouse.organization_key(a."legalEntityId",a."businessUnitId",a."departmentId",a."officeId",a."validFrom") organization_key,
      count(*) FILTER (WHERE e."isActive")::integer active_count,
      count(*) FILTER (WHERE e."isActive" AND coalesce(att.is_present,false))::integer present_count,
      count(*) FILTER (WHERE e."isActive" AND coalesce(att.is_absent,false))::integer absent_count,
      count(*) FILTER (WHERE e."isActive" AND coalesce(lc.approved_leave,false))::integer approved_leave_count,
      count(*) FILTER (WHERE e."isActive" AND coalesce(lc.pending_leave,false))::integer pending_leave_count
    FROM assignment a JOIN identity."Employee" e ON e.id=a."employeeId"
    LEFT JOIN attendance att ON att."employeeId"=e.id LEFT JOIN leave_counts lc ON lc."employeeId"=e.id
    GROUP BY a."legalEntityId",a."businessUnitId",a."departmentId",a."officeId",a."validFrom"
  ), people_by_org AS (
    SELECT organization_key,sum(active_count)::integer active_count,sum(present_count)::integer present_count,
      sum(absent_count)::integer absent_count,sum(approved_leave_count)::integer approved_leave_count,
      sum(pending_leave_count)::integer pending_leave_count
    FROM people_by_scope GROUP BY organization_key
  ), global_requisitions AS (
    SELECT count(*)::integer open_count FROM people."JobRequisition"
    WHERE lower(status::text) NOT IN ('closed','cancelled','rejected','filled')
  ), people_rows AS (
    SELECT p.organization_key,p.active_count,p.present_count,p.absent_count,p.approved_leave_count,p.pending_leave_count,
      CASE WHEN p.organization_key='org:angisoft-technologies' THEN r.open_count ELSE 0 END open_count
    FROM people_by_org p CROSS JOIN global_requisitions r
  )
  INSERT INTO warehouse."FactPeopleSnapshot"
    (id,"snapshotDateKey","organizationKey","activeEmployeeCount","presentEmployeeCount","absentEmployeeCount","approvedLeaveCount","pendingLeaveCount","openRequisitionCount","loadBatchId")
  SELECT 'people:'||v_date_key||':'||md5(organization_key),v_date_key,organization_key,active_count,present_count,absent_count,
    approved_leave_count,pending_leave_count,open_count,p_batch_id FROM people_rows
  ON CONFLICT ("snapshotDateKey","organizationKey") DO UPDATE SET
    "activeEmployeeCount"=excluded."activeEmployeeCount","presentEmployeeCount"=excluded."presentEmployeeCount",
    "absentEmployeeCount"=excluded."absentEmployeeCount","approvedLeaveCount"=excluded."approvedLeaveCount",
    "pendingLeaveCount"=excluded."pendingLeaveCount","openRequisitionCount"=excluded."openRequisitionCount","loadBatchId"=excluded."loadBatchId";
  GET DIAGNOSTICS v_count=ROW_COUNT; v_rows:=v_rows+v_count;

  WITH item_rows AS (
    SELECT 'BLOG'::text content_type,count(*)::integer total_count,count(*) FILTER (WHERE published)::integer published_count,
      count(*) FILTER (WHERE NOT published)::integer draft_count,coalesce(sum(views),0)::bigint views,coalesce(sum(likes),0)::bigint likes FROM content."BlogPost"
    UNION ALL SELECT 'STAFF_BLOG',count(*)::integer,count(*) FILTER (WHERE published)::integer,count(*) FILTER (WHERE NOT published)::integer,0::bigint,0::bigint FROM content."StaffBlog"
    UNION ALL SELECT 'PRODUCT',count(*)::integer,count(*) FILTER (WHERE published)::integer,count(*) FILTER (WHERE NOT published)::integer,0::bigint,0::bigint FROM content."Product"
    UNION ALL SELECT 'SERVICE',count(*)::integer,count(*) FILTER (WHERE published)::integer,count(*) FILTER (WHERE NOT published)::integer,0::bigint,0::bigint FROM content."Service"
    UNION ALL SELECT 'PRICING_PACKAGE',count(*)::integer,count(*) FILTER (WHERE published)::integer,count(*) FILTER (WHERE NOT published)::integer,0::bigint,0::bigint FROM content."PricingPackage"
    UNION ALL SELECT 'JOB_POSTING',count(*)::integer,count(*) FILTER (WHERE published)::integer,count(*) FILTER (WHERE NOT published)::integer,0::bigint,0::bigint FROM content."JobPosting"
    UNION ALL SELECT 'INDUSTRY',count(*)::integer,count(*) FILTER (WHERE active)::integer,count(*) FILTER (WHERE NOT active)::integer,0::bigint,0::bigint FROM content."Industry"
    UNION ALL SELECT 'SOLUTION',count(*)::integer,count(*) FILTER (WHERE active)::integer,count(*) FILTER (WHERE NOT active)::integer,0::bigint,0::bigint FROM content."Solution"
    UNION ALL SELECT 'TESTIMONIAL',count(*)::integer,count(*) FILTER (WHERE confirmed AND NOT rejected)::integer,count(*) FILTER (WHERE NOT confirmed AND NOT rejected)::integer,0::bigint,coalesce(sum("helpfulCount"),0)::bigint FROM content."Testimonial"
    UNION ALL SELECT 'NEWSLETTER',count(*)::integer,count(*) FILTER (WHERE lower(status)='sent')::integer,count(*) FILTER (WHERE lower(status)<>'sent')::integer,coalesce(sum("openCount"),0)::bigint,coalesce(sum("clickCount"),0)::bigint FROM content."Newsletter"
    UNION ALL SELECT 'CAMPAIGN',count(*)::integer,count(*) FILTER (WHERE lower(status) IN ('active','completed','published'))::integer,count(*) FILTER (WHERE lower(status) NOT IN ('active','completed','published','cancelled'))::integer,0::bigint,0::bigint FROM content."Campaign"
    UNION ALL SELECT 'CONTENT_CALENDAR',count(*)::integer,count(*) FILTER (WHERE lower(status) IN ('published','complete','completed'))::integer,count(*) FILTER (WHERE lower(status) NOT IN ('published','complete','completed','cancelled'))::integer,0::bigint,0::bigint FROM content."ContentCalendarEntry"
    UNION ALL SELECT 'CONTENT_BRIEF',count(*)::integer,count(*) FILTER (WHERE lower(status) IN ('approved','complete','completed'))::integer,count(*) FILTER (WHERE lower(status) NOT IN ('approved','complete','completed','cancelled'))::integer,0::bigint,0::bigint FROM content."ContentBrief"
    UNION ALL SELECT 'ASSET',count(*)::integer,count(*) FILTER (WHERE lower(status)='active')::integer,count(*) FILTER (WHERE lower(status)<>'active')::integer,0::bigint,0::bigint FROM content."AssetLibraryItem"
  )
  INSERT INTO warehouse."FactContentSnapshot"
    (id,"snapshotDateKey","organizationKey","contentType","totalItems","publishedItems","draftItems","lifetimeViews","lifetimeLikes","loadBatchId")
  SELECT 'content:'||v_date_key||':'||content_type,v_date_key,'org:angisoft-technologies',content_type,total_count,published_count,draft_count,views,likes,p_batch_id
  FROM item_rows
  ON CONFLICT ("snapshotDateKey","organizationKey","contentType") DO UPDATE SET "totalItems"=excluded."totalItems",
    "publishedItems"=excluded."publishedItems","draftItems"=excluded."draftItems","lifetimeViews"=excluded."lifetimeViews",
    "lifetimeLikes"=excluded."lifetimeLikes","loadBatchId"=excluded."loadBatchId";
  GET DIAGNOSTICS v_count=ROW_COUNT; v_rows:=v_rows+v_count;
  RETURN v_rows;
END;
$$;

ALTER FUNCTION warehouse.refresh_enterprise(date) RENAME TO refresh_enterprise_organization_scopes;
CREATE OR REPLACE FUNCTION warehouse.refresh_enterprise(p_as_of date DEFAULT current_date)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v_result jsonb;
  v_batch_id text;
  v_rows bigint;
BEGIN
  v_result := warehouse.refresh_enterprise_organization_scopes(p_as_of);
  IF v_result->>'status' <> 'succeeded' THEN RETURN v_result; END IF;
  v_batch_id := v_result->>'batchId';
  BEGIN
    v_rows := warehouse.refresh_enterprise_domain_facts(p_as_of,v_batch_id);
    UPDATE warehouse."LoadBatch" SET "rowsUpserted"="rowsUpserted"+v_rows WHERE id=v_batch_id;
    RETURN v_result || jsonb_build_object('domainRowsInsertedOrUpdated',v_rows);
  EXCEPTION WHEN OTHERS THEN
    UPDATE warehouse."LoadBatch" SET status='FAILED',"completedAt"=clock_timestamp(),"errorCode"=SQLSTATE,"errorMessage"=left(SQLERRM,2000)
      WHERE id=v_batch_id;
    RETURN v_result || jsonb_build_object('status','failed','sqlState',SQLSTATE,'error',left(SQLERRM,2000));
  END;
END;
$$;

CREATE OR REPLACE VIEW analytics.vw_people_daily AS
SELECT d."calendarDate",f."organizationKey",f."activeEmployeeCount",f."presentEmployeeCount",f."absentEmployeeCount",
       f."approvedLeaveCount",f."pendingLeaveCount",f."openRequisitionCount",b."completedAt" AS "refreshedAt"
FROM warehouse."FactPeopleSnapshot" f JOIN warehouse."DimDate" d ON d."dateKey"=f."snapshotDateKey"
JOIN warehouse."LoadBatch" b ON b.id=f."loadBatchId";

CREATE OR REPLACE VIEW analytics.vw_content_daily AS
SELECT d."calendarDate",f."organizationKey",f."contentType",f."totalItems",f."publishedItems",f."draftItems",
       f."lifetimeViews",f."lifetimeLikes",b."completedAt" AS "refreshedAt"
FROM warehouse."FactContentSnapshot" f JOIN warehouse."DimDate" d ON d."dateKey"=f."snapshotDateKey"
JOIN warehouse."LoadBatch" b ON b.id=f."loadBatchId";

CREATE OR REPLACE VIEW analytics.vw_client_health AS
SELECT c.id AS "clientId",c.name AS "clientName",c."createdAt",
       coalesce(b.booking_count,0)::bigint AS "bookingCount",
       coalesce(p.project_count,0)::bigint AS "projectCount",
       coalesce(p.open_project_count,0)::bigint AS "openProjectCount",
       coalesce(i.overdue_invoice_count,0)::bigint AS "overdueInvoiceCount",
       coalesce(i.outstanding_balance,0) AS "outstandingBalance",
       coalesce(t.open_ticket_count,0)::bigint AS "openTicketCount",
       greatest(c."createdAt",b.last_booking_at,p.last_project_at,i.last_invoice_at,t.last_ticket_at) AS "lastActivityAt"
FROM core."Client" c
LEFT JOIN LATERAL (
  SELECT count(*) booking_count,max(coalesce(x."submittedAt",x."createdAt")) last_booking_at
  FROM bookings."Booking" x WHERE x."clientId"=c.id
) b ON true
LEFT JOIN LATERAL (
  SELECT count(*) project_count,count(*) FILTER (WHERE p.status::text NOT IN ('COMPLETED','DELIVERED','CANCELLED')) open_project_count,
         max(p."updatedAt") last_project_at
  FROM projects."ClientProject" p WHERE p."clientId"=c.id
) p ON true
LEFT JOIN LATERAL (
  SELECT count(*) FILTER (WHERE x."dueAt"<now() AND x."balanceDue">0) overdue_invoice_count,
         sum(greatest(0,x."balanceDue")) outstanding_balance,max(x."updatedAt") last_invoice_at
  FROM crm."Invoice" x WHERE x."clientId"=c.id
) i ON true
LEFT JOIN LATERAL (
  SELECT count(*) FILTER (WHERE lower(x.status) NOT IN ('closed','resolved','complete','cancelled')) open_ticket_count,
         max(x."updatedAt") last_ticket_at
  FROM crm."SupportTicket" x WHERE x."clientId"=c.id
) t ON true;

COMMIT;
