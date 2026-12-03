BEGIN;

ALTER TABLE warehouse."LoadBatch"
  ADD COLUMN "rowsUpserted" bigint NOT NULL DEFAULT 0,
  ADD CONSTRAINT "LoadBatch_rows_upserted_check" CHECK ("rowsUpserted" >= 0);

-- Idempotent incremental load for operational facts. Source keys stay stable,
-- latest source state updates the current snapshot, and the advisory lock
-- prevents overlapping scheduled/manual refreshes.
CREATE OR REPLACE FUNCTION warehouse.refresh_enterprise(p_as_of date DEFAULT current_date)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v_batch text := 'refresh:' || to_char(p_as_of,'YYYYMMDD') || ':' ||
                  to_char(clock_timestamp(),'YYYYMMDDHH24MISSMS');
  v_started timestamptz := clock_timestamp();
  v_read bigint := 0;
  v_written bigint := 0;
  v_count bigint;
BEGIN
  IF p_as_of IS NULL OR p_as_of < date '2010-01-01' OR p_as_of > date '2040-12-31' THEN
    RAISE EXCEPTION 'Warehouse refresh date is outside DimDate coverage';
  END IF;
  IF NOT pg_try_advisory_xact_lock(hashtextextended('angisoft:warehouse:enterprise-refresh',0)) THEN
    RETURN jsonb_build_object('status','skipped','reason','refresh already running','asOf',p_as_of);
  END IF;

  PERFORM warehouse.populate_dim_date(p_as_of - 1,p_as_of + 1);
  INSERT INTO warehouse."LoadBatch" (id,"subjectArea","sourceSystem",status,"startedAt")
    VALUES (v_batch,'ENTERPRISE','AngiSoft PostgreSQL','RUNNING',v_started);
  BEGIN

  INSERT INTO warehouse."DimClient" ("clientKey","sourceClientId","clientName","countryCode","validFrom","isCurrent")
    SELECT 'client:'||id,id,name,CASE WHEN location ~ '^[A-Z]{2}$' THEN location ELSE NULL END,"createdAt",true FROM core."Client"
    ON CONFLICT ("sourceClientId","validFrom") DO UPDATE SET "clientName"=excluded."clientName","countryCode"=excluded."countryCode","isCurrent"=true;
  INSERT INTO warehouse."DimProduct" ("productKey","sourceProductId","productName","productType",category,"validFrom","isCurrent")
    SELECT 'product:'||id,id,name,status::text,category,"createdAt",true FROM content."Product"
    ON CONFLICT ("sourceProductId","validFrom") DO UPDATE SET "productName"=excluded."productName","productType"=excluded."productType",category=excluded.category,"isCurrent"=true;
  INSERT INTO warehouse."DimActor" ("actorKey","sourceActorId","actorType","displayName","roleName","validFrom","isCurrent")
    SELECT 'employee:'||id,id,'EMPLOYEE',concat_ws(' ',"firstName","lastName"),role::text,"createdAt",true FROM identity."Employee"
    UNION ALL SELECT 'agent:'||id,id,'AI_AGENT',name,role,"createdAt",true FROM system."Agent"
    ON CONFLICT ("sourceActorId","actorType","validFrom") DO UPDATE SET "displayName"=excluded."displayName","roleName"=excluded."roleName","isCurrent"=true;
  INSERT INTO warehouse."DimProvider" ("providerKey","providerCode","providerName","providerType","regionCode")
    SELECT 'provider:'||upper(regexp_replace(provider,'[^A-Za-z0-9]+','-','g')),upper(provider),initcap(provider),'PAYMENT',
      CASE WHEN upper(provider) IN ('MPESA','PAYHERO','PAYHERO_MPESA') THEN 'KE' ELSE 'INTL' END
      FROM finance."FinanceTransaction" WHERE provider IS NOT NULL
    UNION ALL SELECT 'provider:ZOHO','ZOHO','Zoho Mail','COMMUNICATIONS','INTL'
    UNION ALL SELECT 'provider:WHATSAPP','WHATSAPP','WhatsApp','COMMUNICATIONS','INTL'
    UNION ALL SELECT 'provider:META','META','Meta Graph API','COMMUNICATIONS','INTL'
    UNION ALL SELECT 'provider:TELEGRAM','TELEGRAM','Telegram','COMMUNICATIONS','INTL'
    ON CONFLICT ("providerCode") DO UPDATE SET "providerName"=excluded."providerName","providerType"=excluded."providerType","regionCode"=excluded."regionCode";

  SELECT count(*) INTO v_count FROM finance."FinanceTransaction"; v_read := v_read + v_count;
  INSERT INTO warehouse."FactFinanceTransaction" (id,"sourceSystem","sourceTransactionId","dateKey","organizationKey","providerKey","transactionType",status,"currencyCode","grossAmount","feeAmount","netAmount","loadBatchId","recordedAt")
    SELECT 'finance:'||f.id,'AngiSoft',f.id,to_char(f."occurredAt"::date,'YYYYMMDD')::int,'org:angisoft-technologies',p."providerKey",f."transactionType",upper(f.status),upper(f.currency),abs(f.amount),abs(f.fee),CASE WHEN f.net=0 THEN abs(f.amount)-abs(f.fee) ELSE abs(f.net) END,v_batch,f."occurredAt"
    FROM finance."FinanceTransaction" f JOIN warehouse."DimDate" d ON d."calendarDate"=f."occurredAt"::date LEFT JOIN warehouse."DimProvider" p ON p."providerCode"=upper(f.provider)
    ON CONFLICT ("sourceSystem","sourceTransactionId") DO UPDATE SET "dateKey"=excluded."dateKey","providerKey"=excluded."providerKey","transactionType"=excluded."transactionType",status=excluded.status,"currencyCode"=excluded."currencyCode","grossAmount"=excluded."grossAmount","feeAmount"=excluded."feeAmount","netAmount"=excluded."netAmount","loadBatchId"=excluded."loadBatchId","recordedAt"=excluded."recordedAt";
  GET DIAGNOSTICS v_count = ROW_COUNT; v_written := v_written + v_count;

  SELECT count(*) INTO v_count FROM communications_zoho."ZohoMessage";
  SELECT v_count + (SELECT count(*) FROM communications_whatsapp."WhatsAppMessage")
                 + (SELECT count(*) FROM communications_meta."MetaDirectMessage")
                 + (SELECT count(*) FROM communications_telegram."TelegramMessage") INTO v_count;
  v_read := v_read + v_count;
  INSERT INTO warehouse."FactCommunicationDelivery" (id,"sourceSystem","sourceMessageId","dateKey","organizationKey","providerKey",channel,direction,"deliveryStatus","loadBatchId")
    SELECT source_system||':'||message_id,source_system,message_id,to_char(event_at::date,'YYYYMMDD')::int,'org:angisoft-technologies',provider_key,channel,direction,status,v_batch
    FROM (
      SELECT 'ZOHO'::text source_system,m.id message_id,coalesce(m."receivedAt",m."sentAt",m."createdAt") event_at,'provider:ZOHO'::text provider_key,'EMAIL'::text channel,
             CASE WHEN m."fromAddress" IS NULL THEN 'OUTBOUND' ELSE 'INBOUND' END::text direction,m."syncStatus"::text status FROM communications_zoho."ZohoMessage" m
      UNION ALL SELECT 'WHATSAPP',m.id,coalesce(m."sentAt",m."createdAt"),'provider:WHATSAPP','WHATSAPP',m.direction,m.status FROM communications_whatsapp."WhatsAppMessage" m
      UNION ALL SELECT 'META-'||upper(m.network),m.id,coalesce(m."sentAt",m."createdAt"),'provider:META',upper(m.network),m.direction,m.status FROM communications_meta."MetaDirectMessage" m
      UNION ALL SELECT 'TELEGRAM',m.id,coalesce(m."sentAt",m."createdAt"),'provider:TELEGRAM','TELEGRAM',m.direction,'SENT' FROM communications_telegram."TelegramMessage" m
    ) messages JOIN warehouse."DimDate" d ON d."calendarDate"=event_at::date
    ON CONFLICT ("sourceSystem","sourceMessageId") DO UPDATE SET "dateKey"=excluded."dateKey","providerKey"=excluded."providerKey",channel=excluded.channel,direction=excluded.direction,"deliveryStatus"=excluded."deliveryStatus","loadBatchId"=excluded."loadBatchId";
  GET DIAGNOSTICS v_count = ROW_COUNT; v_written := v_written + v_count;

  SELECT count(*) INTO v_count FROM people."AttendanceRecord";
  SELECT v_count + (SELECT count(*) FROM system."AgentRun") INTO v_count; v_read := v_read + v_count;
  INSERT INTO warehouse."FactWorkforceDaily" (id,"dateKey","organizationKey","actorKey","attendanceStatus","scheduledMinutes","workedMinutes","leaveMinutes","assignedWorkItems","completedWorkItems","loadBatchId")
    SELECT 'attendance:'||a."employeeId"||':'||to_char(a.work_date,'YYYYMMDD'),to_char(a.work_date,'YYYYMMDD')::int,'org:angisoft-technologies','employee:'||a."employeeId",a.status,0,
           CASE WHEN a."checkInAt" IS NOT NULL AND a."checkOutAt" IS NOT NULL THEN greatest(0,extract(epoch FROM (a."checkOutAt"-a."checkInAt"))/60)::int ELSE 0 END,0,0,0,v_batch
    FROM (SELECT "employeeId","workDate"::date work_date,min(status) status,min("checkInAt") "checkInAt",max("checkOutAt") "checkOutAt" FROM people."AttendanceRecord" GROUP BY "employeeId","workDate"::date) a
    JOIN warehouse."DimDate" d ON d."calendarDate"=a.work_date JOIN warehouse."DimActor" actor ON actor."sourceActorId"=a."employeeId" AND actor."actorType"='EMPLOYEE' AND actor."isCurrent"
    ON CONFLICT ("dateKey","organizationKey","actorKey") DO UPDATE SET "attendanceStatus"=excluded."attendanceStatus","workedMinutes"=excluded."workedMinutes","loadBatchId"=excluded."loadBatchId";
  GET DIAGNOSTICS v_count = ROW_COUNT; v_written := v_written + v_count;
  INSERT INTO warehouse."FactWorkforceDaily" (id,"dateKey","organizationKey","actorKey","attendanceStatus","assignedWorkItems","completedWorkItems","loadBatchId")
    SELECT 'agent-work:'||r."agentId"||':'||to_char(r.work_date,'YYYYMMDD'),to_char(r.work_date,'YYYYMMDD')::int,'org:angisoft-technologies','agent:'||r."agentId",'ACTIVE',count(*),count(*) FILTER (WHERE r.status='completed'),v_batch
    FROM (SELECT "agentId","startedAt"::date work_date,status FROM system."AgentRun") r JOIN warehouse."DimDate" d ON d."calendarDate"=r.work_date
    JOIN warehouse."DimActor" actor ON actor."sourceActorId"=r."agentId" AND actor."actorType"='AI_AGENT' AND actor."isCurrent"
    GROUP BY r."agentId",r.work_date
    ON CONFLICT ("dateKey","organizationKey","actorKey") DO UPDATE SET "assignedWorkItems"=excluded."assignedWorkItems","completedWorkItems"=excluded."completedWorkItems","loadBatchId"=excluded."loadBatchId";
  GET DIAGNOSTICS v_count = ROW_COUNT; v_written := v_written + v_count;

  SELECT count(*) INTO v_count FROM communications_meta."MetaPostInsightSnapshot"; v_read := v_read + v_count;
  INSERT INTO warehouse."FactMetaPostPerformance" (id,"sourceSnapshotId","dateKey","organizationKey",network,"postId",impressions,reach,likes,comments,shares,saves,clicks,"loadBatchId")
    SELECT 'meta-insight:'||s.id,s.id,to_char(s."measuredAt"::date,'YYYYMMDD')::int,'org:angisoft-technologies',coalesce(p.network,'UNKNOWN'),s."postId",s.impressions,s.reach,s.likes,s.comments,s.shares,s.saves,s.clicks,v_batch
    FROM communications_meta."MetaPostInsightSnapshot" s JOIN warehouse."DimDate" d ON d."calendarDate"=s."measuredAt"::date LEFT JOIN communications_meta."MetaPost" p ON p.id=s."postId"
    ON CONFLICT ("sourceSnapshotId") DO UPDATE SET "dateKey"=excluded."dateKey",network=excluded.network,"postId"=excluded."postId",impressions=excluded.impressions,reach=excluded.reach,likes=excluded.likes,comments=excluded.comments,shares=excluded.shares,saves=excluded.saves,clicks=excluded.clicks,"loadBatchId"=excluded."loadBatchId";
  GET DIAGNOSTICS v_count = ROW_COUNT; v_written := v_written + v_count;

  SELECT count(*) INTO v_count FROM analytics."PageView"; v_read := v_read + v_count;
  INSERT INTO warehouse."FactWebTrafficDaily" (id,"dateKey","organizationKey",path,"referrerHost","viewCount","sessionCount","loadBatchId")
    SELECT 'web:'||to_char(p."createdAt"::date,'YYYYMMDD')||':'||md5(p.path||coalesce(split_part(p.referrer,'/',3),'')),to_char(p."createdAt"::date,'YYYYMMDD')::int,'org:angisoft-technologies',p.path,coalesce(nullif(split_part(p.referrer,'/',3),''),''),count(*),count(DISTINCT p."sessionId"),v_batch
    FROM analytics."PageView" p JOIN warehouse."DimDate" d ON d."calendarDate"=p."createdAt"::date
    GROUP BY p."createdAt"::date,p.path,split_part(p.referrer,'/',3)
    ON CONFLICT ("dateKey",path,"referrerHost") DO UPDATE SET "viewCount"=excluded."viewCount","sessionCount"=excluded."sessionCount","loadBatchId"=excluded."loadBatchId";
  GET DIAGNOSTICS v_count = ROW_COUNT; v_written := v_written + v_count;

  SELECT count(*) INTO v_count FROM security."AuditLog"; v_read := v_read + v_count;
  INSERT INTO warehouse."FactSecurityDaily" (id,"dateKey","organizationKey","actorRole",action,entity,"eventCount","loadBatchId")
    SELECT 'security:'||to_char(a."createdAt"::date,'YYYYMMDD')||':'||md5(coalesce(a."actorRole",'')||a.action||a.entity),to_char(a."createdAt"::date,'YYYYMMDD')::int,'org:angisoft-technologies',a."actorRole",a.action,a.entity,count(*),v_batch
    FROM security."AuditLog" a JOIN warehouse."DimDate" d ON d."calendarDate"=a."createdAt"::date
    GROUP BY a."createdAt"::date,a."actorRole",a.action,a.entity
    ON CONFLICT (id) DO UPDATE SET "eventCount"=excluded."eventCount","loadBatchId"=excluded."loadBatchId";
  GET DIAGNOSTICS v_count = ROW_COUNT; v_written := v_written + v_count;

  SELECT count(*) INTO v_count FROM crm."Opportunity"; v_read := v_read + v_count;
  INSERT INTO warehouse."FactSalesOpportunitySnapshot" (id,"sourceOpportunityId","snapshotDateKey","organizationKey","clientKey","ownerActorKey",stage,status,"probabilityPct","expectedAmount","currencyCode","daysOpen","loadBatchId")
    SELECT 'opportunity:'||o.id||':'||to_char(p_as_of,'YYYYMMDD'),o.id,to_char(p_as_of,'YYYYMMDD')::int,'org:angisoft-technologies',c."clientKey",a."actorKey",o.stage,'OPEN',o.probability,o.value,upper(o.currency),greatest(0,p_as_of-o."createdAt"::date),v_batch
    FROM crm."Opportunity" o JOIN warehouse."DimDate" d ON d."calendarDate"=p_as_of LEFT JOIN warehouse."DimClient" c ON c."sourceClientId"=o."clientId" AND c."isCurrent" LEFT JOIN warehouse."DimActor" a ON a."sourceActorId"=o."assignedToId" AND a."actorType"='EMPLOYEE' AND a."isCurrent"
    ON CONFLICT ("sourceOpportunityId","snapshotDateKey") DO UPDATE SET "clientKey"=excluded."clientKey","ownerActorKey"=excluded."ownerActorKey",stage=excluded.stage,status=excluded.status,"probabilityPct"=excluded."probabilityPct","expectedAmount"=excluded."expectedAmount","currencyCode"=excluded."currencyCode","daysOpen"=excluded."daysOpen","loadBatchId"=excluded."loadBatchId";
  GET DIAGNOSTICS v_count = ROW_COUNT; v_written := v_written + v_count;
  SELECT count(*) INTO v_count FROM crm."Lead"; v_read := v_read + v_count;
  INSERT INTO warehouse."FactLeadSnapshot" (id,"sourceLeadId","snapshotDateKey","organizationKey","ownerActorKey",source,stage,status,"expectedAmount","currencyCode","daysOpen","loadBatchId")
    SELECT 'lead:'||l.id||':'||to_char(p_as_of,'YYYYMMDD'),l.id,to_char(p_as_of,'YYYYMMDD')::int,'org:angisoft-technologies',a."actorKey",l.source,l.stage,l.status,l.value,upper(l.currency),greatest(0,p_as_of-l."createdAt"::date),v_batch
    FROM crm."Lead" l JOIN warehouse."DimDate" d ON d."calendarDate"=p_as_of LEFT JOIN warehouse."DimActor" a ON a."sourceActorId"=l."assignedToId" AND a."actorType"='EMPLOYEE' AND a."isCurrent"
    ON CONFLICT ("sourceLeadId","snapshotDateKey") DO UPDATE SET "ownerActorKey"=excluded."ownerActorKey",source=excluded.source,stage=excluded.stage,status=excluded.status,"expectedAmount"=excluded."expectedAmount","currencyCode"=excluded."currencyCode","daysOpen"=excluded."daysOpen","loadBatchId"=excluded."loadBatchId";
  GET DIAGNOSTICS v_count = ROW_COUNT; v_written := v_written + v_count;
  SELECT count(*) INTO v_count FROM crm."Invoice"; v_read := v_read + v_count;
  INSERT INTO warehouse."FactInvoiceSnapshot" (id,"sourceInvoiceId","snapshotDateKey","issueDateKey","dueDateKey","organizationKey","clientKey",status,"currencyCode","totalAmount","paidAmount","balanceDue","daysOverdue","loadBatchId")
    SELECT 'invoice:'||i.id||':'||to_char(p_as_of,'YYYYMMDD'),i.id,to_char(p_as_of,'YYYYMMDD')::int,CASE WHEN i."issuedAt" IS NULL THEN NULL ELSE to_char(i."issuedAt"::date,'YYYYMMDD')::int END,CASE WHEN i."dueAt" IS NULL THEN NULL ELSE to_char(i."dueAt"::date,'YYYYMMDD')::int END,'org:angisoft-technologies',c."clientKey",i.status,upper(i.currency),i.total,i."amountPaid",greatest(0,i."balanceDue"),CASE WHEN i."dueAt"::date<p_as_of AND i."balanceDue">0 THEN p_as_of-i."dueAt"::date ELSE 0 END,v_batch
    FROM crm."Invoice" i JOIN warehouse."DimDate" d ON d."calendarDate"=p_as_of LEFT JOIN warehouse."DimClient" c ON c."sourceClientId"=i."clientId" AND c."isCurrent"
    ON CONFLICT ("sourceInvoiceId","snapshotDateKey") DO UPDATE SET "issueDateKey"=excluded."issueDateKey","dueDateKey"=excluded."dueDateKey","clientKey"=excluded."clientKey",status=excluded.status,"currencyCode"=excluded."currencyCode","totalAmount"=excluded."totalAmount","paidAmount"=excluded."paidAmount","balanceDue"=excluded."balanceDue","daysOverdue"=excluded."daysOverdue","loadBatchId"=excluded."loadBatchId";
  GET DIAGNOSTICS v_count = ROW_COUNT; v_written := v_written + v_count;

  SELECT count(*) INTO v_count FROM projects."ClientProject"; v_read := v_read + v_count;
  INSERT INTO warehouse."FactProjectSnapshot" (id,"sourceProjectId","snapshotDateKey","organizationKey","clientKey","ownerActorKey",status,"completionPct","isAtRisk","isOverdue","loadBatchId")
    SELECT 'client-project:'||p.id||':'||to_char(p_as_of,'YYYYMMDD'),p.id,to_char(p_as_of,'YYYYMMDD')::int,'org:angisoft-technologies',c."clientKey",a."actorKey",p.status::text,p.progress,p.status::text IN ('PAUSED','BLOCKED'),p."dueAt" IS NOT NULL AND p."dueAt"::date<p_as_of AND p.status::text NOT IN ('COMPLETED','DELIVERED','CANCELLED'),v_batch
    FROM projects."ClientProject" p JOIN warehouse."DimDate" d ON d."calendarDate"=p_as_of LEFT JOIN warehouse."DimClient" c ON c."sourceClientId"=p."clientId" AND c."isCurrent" LEFT JOIN warehouse."DimActor" a ON a."sourceActorId"=p."ownerId" AND a."actorType"='EMPLOYEE' AND a."isCurrent"
    ON CONFLICT ("sourceProjectId","snapshotDateKey") DO UPDATE SET "clientKey"=excluded."clientKey","ownerActorKey"=excluded."ownerActorKey",status=excluded.status,"completionPct"=excluded."completionPct","isAtRisk"=excluded."isAtRisk","isOverdue"=excluded."isOverdue","loadBatchId"=excluded."loadBatchId";
  GET DIAGNOSTICS v_count = ROW_COUNT; v_written := v_written + v_count;

  SELECT count(*) INTO v_count FROM bookings."Booking"; v_read := v_read + v_count;
  INSERT INTO warehouse."FactBooking" (id,"sourceBookingId","submittedDateKey","organizationKey","clientKey","productKey",status,"projectType","quotedAmount","currencyCode","leadTimeDays","loadBatchId")
    SELECT 'booking:'||b.id,b.id,to_char(coalesce(b."submittedAt",b."createdAt")::date,'YYYYMMDD')::int,'org:angisoft-technologies',c."clientKey",d."productKey",b.status::text,b."projectType"::text,b."quotedAmount",upper(coalesce(b."quotedCurrency",b.currency)),NULL,v_batch
    FROM bookings."Booking" b JOIN warehouse."DimDate" dt ON dt."calendarDate"=coalesce(b."submittedAt",b."createdAt")::date LEFT JOIN warehouse."DimClient" c ON c."sourceClientId"=b."clientId" AND c."isCurrent" LEFT JOIN content."Product" p ON p.slug=b."productSlug" LEFT JOIN warehouse."DimProduct" d ON d."sourceProductId"=p.id AND d."isCurrent"
    ON CONFLICT ("sourceBookingId") DO UPDATE SET "submittedDateKey"=excluded."submittedDateKey","clientKey"=excluded."clientKey","productKey"=excluded."productKey",status=excluded.status,"projectType"=excluded."projectType","quotedAmount"=excluded."quotedAmount","currencyCode"=excluded."currencyCode","loadBatchId"=excluded."loadBatchId";
  GET DIAGNOSTICS v_count = ROW_COUNT; v_written := v_written + v_count;

  SELECT count(*) INTO v_count FROM crm."SupportTicket"; v_read := v_read + v_count;
  INSERT INTO warehouse."FactSupportTicket" (id,"sourceTicketId","createdDateKey","resolvedDateKey","organizationKey","clientKey",priority,status,"isSlaBreached","resolutionMinutes","loadBatchId")
    SELECT 'ticket:'||t.id,t.id,to_char(t."createdAt"::date,'YYYYMMDD')::int,CASE WHEN t.status IN ('closed','resolved','complete') THEN to_char(t."updatedAt"::date,'YYYYMMDD')::int ELSE NULL END,'org:angisoft-technologies',c."clientKey",t.priority,t.status,t."slaBreachedAt" IS NOT NULL,CASE WHEN t.status IN ('closed','resolved','complete') THEN greatest(0,extract(epoch FROM (t."updatedAt"-t."createdAt"))/60)::bigint ELSE NULL END,v_batch
    FROM crm."SupportTicket" t JOIN warehouse."DimDate" d ON d."calendarDate"=t."createdAt"::date LEFT JOIN warehouse."DimClient" c ON c."sourceClientId"=t."clientId" AND c."isCurrent"
    ON CONFLICT ("sourceTicketId") DO UPDATE SET "resolvedDateKey"=excluded."resolvedDateKey","clientKey"=excluded."clientKey",priority=excluded.priority,status=excluded.status,"isSlaBreached"=excluded."isSlaBreached","resolutionMinutes"=excluded."resolutionMinutes","loadBatchId"=excluded."loadBatchId";
  GET DIAGNOSTICS v_count = ROW_COUNT; v_written := v_written + v_count;

  SELECT count(*) INTO v_count FROM system."AgentRun"; v_read := v_read + v_count;
  INSERT INTO warehouse."FactAgentRun" (id,"sourceRunId","dateKey","organizationKey","actorKey","agentKey",trigger,status,"durationMs","hasError","loadBatchId")
    SELECT 'agent-run:'||r.id,r.id,to_char(r."startedAt"::date,'YYYYMMDD')::int,'org:angisoft-technologies',a."actorKey",r."agentKey",r."trigger",r.status,CASE WHEN r."finishedAt" IS NULL THEN NULL ELSE greatest(0,extract(epoch FROM (r."finishedAt"-r."startedAt"))*1000)::bigint END,r.error IS NOT NULL,v_batch
    FROM system."AgentRun" r JOIN warehouse."DimDate" d ON d."calendarDate"=r."startedAt"::date LEFT JOIN warehouse."DimActor" a ON a."sourceActorId"=r."agentId" AND a."actorType"='AI_AGENT' AND a."isCurrent"
    ON CONFLICT ("sourceRunId") DO UPDATE SET "actorKey"=excluded."actorKey","agentKey"=excluded."agentKey",trigger=excluded.trigger,status=excluded.status,"durationMs"=excluded."durationMs","hasError"=excluded."hasError","loadBatchId"=excluded."loadBatchId";
  GET DIAGNOSTICS v_count = ROW_COUNT; v_written := v_written + v_count;

  UPDATE warehouse."LoadBatch" SET status='SUCCEEDED',"completedAt"=clock_timestamp(),"rowsRead"=v_read,"rowsUpserted"=v_written WHERE id=v_batch;
  RETURN jsonb_build_object('status','succeeded','batchId',v_batch,'asOf',p_as_of,'rowsRead',v_read,'rowsInsertedOrUpdated',v_written,'durationMs',round(extract(epoch FROM (clock_timestamp()-v_started))*1000));
  EXCEPTION WHEN OTHERS THEN
    UPDATE warehouse."LoadBatch" SET status='FAILED',"completedAt"=clock_timestamp(),"errorCode"=SQLSTATE,"errorMessage"=left(SQLERRM,2000) WHERE id=v_batch;
    RETURN jsonb_build_object('status','failed','batchId',v_batch,'asOf',p_as_of,'sqlState',SQLSTATE,'error',left(SQLERRM,2000));
  END;
END;
$$;

CREATE OR REPLACE VIEW analytics.vw_enterprise_refresh_freshness AS
SELECT id,"subjectArea","sourceSystem",status,"startedAt","completedAt","rowsRead","rowsInserted","rowsUpdated","rowsUpserted","rowsRejected",
       extract(epoch FROM (now()-coalesce("completedAt","startedAt")))::bigint AS "ageSeconds"
FROM warehouse."LoadBatch" WHERE "subjectArea"='ENTERPRISE';

COMMIT;
