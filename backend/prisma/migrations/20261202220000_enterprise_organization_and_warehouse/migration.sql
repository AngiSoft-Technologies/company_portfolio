BEGIN;
CREATE SCHEMA IF NOT EXISTS organization;
CREATE SCHEMA IF NOT EXISTS warehouse;

CREATE TABLE organization."LegalEntity" (
  id text PRIMARY KEY, "legalName" text NOT NULL, "displayName" text NOT NULL, "registrationNumber" text, "taxIdentifier" text,
  "countryCode" text NOT NULL DEFAULT 'KE', "baseCurrency" text NOT NULL DEFAULT 'KES', status text NOT NULL DEFAULT 'ACTIVE',
  "createdAt" timestamp(3) NOT NULL DEFAULT now(), "updatedAt" timestamp(3) NOT NULL,
  CONSTRAINT "LegalEntity_countryCode_check" CHECK ("countryCode" ~ '^[A-Z]{2}$'), CONSTRAINT "LegalEntity_baseCurrency_check" CHECK ("baseCurrency" ~ '^[A-Z]{3}$')
);
CREATE UNIQUE INDEX "LegalEntity_registrationNumber_key" ON organization."LegalEntity" ("registrationNumber");
CREATE INDEX "LegalEntity_status_country_idx" ON organization."LegalEntity" (status, "countryCode");
CREATE TABLE organization."BusinessUnit" (
  id text PRIMARY KEY, "legalEntityId" text NOT NULL REFERENCES organization."LegalEntity"(id) ON DELETE RESTRICT, code text NOT NULL, name text NOT NULL,
  description text, "managerId" text, status text NOT NULL DEFAULT 'ACTIVE', "validFrom" timestamp(3) NOT NULL DEFAULT now(), "validTo" timestamp(3),
  "createdAt" timestamp(3) NOT NULL DEFAULT now(), "updatedAt" timestamp(3) NOT NULL,
  CONSTRAINT "BusinessUnit_validity_check" CHECK ("validTo" IS NULL OR "validTo" >= "validFrom")
);
CREATE UNIQUE INDEX "BusinessUnit_entity_code_key" ON organization."BusinessUnit" ("legalEntityId", code);
CREATE INDEX "BusinessUnit_entity_status_idx" ON organization."BusinessUnit" ("legalEntityId", status);
CREATE TABLE organization."BusinessUnitOffice" (
  id text PRIMARY KEY, "businessUnitId" text NOT NULL REFERENCES organization."BusinessUnit"(id) ON DELETE RESTRICT,
  "officeId" text NOT NULL REFERENCES people."Office"(id) ON DELETE RESTRICT, "isPrimary" boolean NOT NULL DEFAULT false,
  "validFrom" timestamp(3) NOT NULL DEFAULT now(), "validTo" timestamp(3), "createdAt" timestamp(3) NOT NULL DEFAULT now(),
  CONSTRAINT "BusinessUnitOffice_validity_check" CHECK ("validTo" IS NULL OR "validTo" >= "validFrom")
);
CREATE UNIQUE INDEX "BusinessUnitOffice_scope_key" ON organization."BusinessUnitOffice" ("businessUnitId", "officeId", "validFrom");
CREATE INDEX "BusinessUnitOffice_office_valid_idx" ON organization."BusinessUnitOffice" ("officeId", "validTo");
CREATE TABLE organization."DepartmentOffice" (
  id text PRIMARY KEY, "departmentId" text NOT NULL REFERENCES people."Department"(id) ON DELETE RESTRICT,
  "officeId" text NOT NULL REFERENCES people."Office"(id) ON DELETE RESTRICT,
  "validFrom" timestamp(3) NOT NULL DEFAULT now(), "validTo" timestamp(3), "createdAt" timestamp(3) NOT NULL DEFAULT now(),
  CONSTRAINT "DepartmentOffice_validity_check" CHECK ("validTo" IS NULL OR "validTo" >= "validFrom")
);
CREATE UNIQUE INDEX "DepartmentOffice_scope_key" ON organization."DepartmentOffice" ("departmentId", "officeId", "validFrom");
CREATE INDEX "DepartmentOffice_office_valid_idx" ON organization."DepartmentOffice" ("officeId", "validTo");
CREATE TABLE organization."EmployeeOrgAssignment" (
  id text PRIMARY KEY, "employeeId" text NOT NULL REFERENCES identity."Employee"(id) ON DELETE RESTRICT,
  "legalEntityId" text NOT NULL REFERENCES organization."LegalEntity"(id) ON DELETE RESTRICT,
  "businessUnitId" text REFERENCES organization."BusinessUnit"(id) ON DELETE RESTRICT,
  "departmentId" text REFERENCES people."Department"(id) ON DELETE RESTRICT,
  "officeId" text REFERENCES people."Office"(id) ON DELETE RESTRICT,
  "positionId" text REFERENCES people."Position"(id) ON DELETE RESTRICT,
  "managerId" text REFERENCES identity."Employee"(id) ON DELETE RESTRICT,
  "allocationPct" numeric(7,4) NOT NULL DEFAULT 100, "isPrimary" boolean NOT NULL DEFAULT true,
  "validFrom" timestamp(3) NOT NULL DEFAULT now(), "validTo" timestamp(3),
  "createdAt" timestamp(3) NOT NULL DEFAULT now(), "updatedAt" timestamp(3) NOT NULL,
  CONSTRAINT "EmployeeOrgAssignment_allocation_check" CHECK ("allocationPct" > 0 AND "allocationPct" <= 100),
  CONSTRAINT "EmployeeOrgAssignment_validity_check" CHECK ("validTo" IS NULL OR "validTo" >= "validFrom")
);
CREATE INDEX "EmployeeOrgAssignment_employee_valid_idx" ON organization."EmployeeOrgAssignment" ("employeeId", "validFrom");
CREATE INDEX "EmployeeOrgAssignment_org_scope_idx" ON organization."EmployeeOrgAssignment" ("legalEntityId", "departmentId", "officeId", "validTo");
CREATE UNIQUE INDEX "EmployeeOrgAssignment_employee_primary_current_key" ON organization."EmployeeOrgAssignment" ("employeeId") WHERE "isPrimary" AND "validTo" IS NULL;

CREATE TABLE organization."AgentOrgAssignment" (
  id text PRIMARY KEY, "agentId" text NOT NULL REFERENCES system."Agent"(id) ON DELETE RESTRICT,
  "legalEntityId" text NOT NULL REFERENCES organization."LegalEntity"(id) ON DELETE RESTRICT,
  "businessUnitId" text REFERENCES organization."BusinessUnit"(id) ON DELETE RESTRICT,
  "departmentId" text REFERENCES people."Department"(id) ON DELETE RESTRICT,
  "officeId" text REFERENCES people."Office"(id) ON DELETE RESTRICT,
  "authorityLevel" text NOT NULL DEFAULT 'APPROVAL_REQUIRED', active boolean NOT NULL DEFAULT true,
  "validFrom" timestamp(3) NOT NULL DEFAULT now(), "validTo" timestamp(3),
  "createdAt" timestamp(3) NOT NULL DEFAULT now(), "updatedAt" timestamp(3) NOT NULL,
  CONSTRAINT "AgentOrgAssignment_authority_check" CHECK ("authorityLevel" IN ('READ_ONLY','RECOMMEND','EXECUTE_LOW_RISK','APPROVAL_REQUIRED')),
  CONSTRAINT "AgentOrgAssignment_validity_check" CHECK ("validTo" IS NULL OR "validTo" >= "validFrom")
);
CREATE INDEX "AgentOrgAssignment_agent_valid_idx" ON organization."AgentOrgAssignment" ("agentId", "validFrom");
CREATE INDEX "AgentOrgAssignment_org_scope_idx" ON organization."AgentOrgAssignment" ("legalEntityId", "departmentId", "officeId", active);
CREATE UNIQUE INDEX "AgentOrgAssignment_agent_entity_current_key" ON organization."AgentOrgAssignment" ("agentId", "legalEntityId") WHERE active AND "validTo" IS NULL;

CREATE TABLE warehouse."LoadBatch" (
 id text PRIMARY KEY, "subjectArea" text NOT NULL, "sourceSystem" text NOT NULL, "startedAt" timestamp(3) NOT NULL DEFAULT now(),
 "completedAt" timestamp(3), status text NOT NULL DEFAULT 'RUNNING', "rowsRead" bigint NOT NULL DEFAULT 0, "rowsInserted" bigint NOT NULL DEFAULT 0,
 "rowsUpdated" bigint NOT NULL DEFAULT 0, "rowsRejected" bigint NOT NULL DEFAULT 0, watermark text, "errorCode" text, "errorMessage" text,
 CONSTRAINT "LoadBatch_status_check" CHECK (status IN ('RUNNING','SUCCEEDED','PARTIAL','FAILED')),
 CONSTRAINT "LoadBatch_counts_check" CHECK ("rowsRead" >= 0 AND "rowsInserted" >= 0 AND "rowsUpdated" >= 0 AND "rowsRejected" >= 0)
);
CREATE INDEX "LoadBatch_subject_started_idx" ON warehouse."LoadBatch" ("subjectArea", "startedAt");
CREATE INDEX "LoadBatch_status_started_idx" ON warehouse."LoadBatch" (status, "startedAt");
CREATE TABLE warehouse."LoadIssue" (
 id text PRIMARY KEY, "batchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id) ON DELETE RESTRICT,
 "sourceKey" text, severity text NOT NULL DEFAULT 'ERROR', "issueCode" text NOT NULL, detail text NOT NULL,
 "occurredAt" timestamp(3) NOT NULL DEFAULT now(), CONSTRAINT "LoadIssue_severity_check" CHECK (severity IN ('INFO','WARN','ERROR'))
);
CREATE INDEX "LoadIssue_batch_severity_idx" ON warehouse."LoadIssue" ("batchId", severity);
CREATE TABLE warehouse."DimDate" (
 "dateKey" integer PRIMARY KEY, "calendarDate" date NOT NULL UNIQUE, year integer NOT NULL, quarter integer NOT NULL, month integer NOT NULL,
 "monthName" text NOT NULL, "weekOfYear" integer NOT NULL, "dayOfMonth" integer NOT NULL, "dayOfWeek" integer NOT NULL,
 "dayName" text NOT NULL, "isWeekend" boolean NOT NULL, "isMonthEnd" boolean NOT NULL, "fiscalYear" integer, "fiscalQuarter" integer,
 CONSTRAINT "DimDate_date_key_check" CHECK ("dateKey" = to_char("calendarDate", 'YYYYMMDD')::integer),
 CONSTRAINT "DimDate_quarter_check" CHECK (quarter BETWEEN 1 AND 4 AND month BETWEEN 1 AND 12)
);
CREATE INDEX "DimDate_ymd_idx" ON warehouse."DimDate" (year, month, "dayOfMonth");
CREATE TABLE warehouse."DimOrganization" (
 "organizationKey" text PRIMARY KEY, "legalEntityId" text, "businessUnitId" text, "departmentId" text, "officeId" text,
 "legalEntityName" text NOT NULL, "businessUnitName" text, "departmentName" text, "officeName" text, "countryCode" text,
 "validFrom" timestamp(3) NOT NULL, "validTo" timestamp(3), "isCurrent" boolean NOT NULL DEFAULT true,
 CONSTRAINT "DimOrganization_validity_check" CHECK ("validTo" IS NULL OR "validTo" >= "validFrom")
);
CREATE UNIQUE INDEX "DimOrganization_source_valid_key" ON warehouse."DimOrganization" ("legalEntityId", "businessUnitId", "departmentId", "officeId", "validFrom");
CREATE INDEX "DimOrganization_current_country_idx" ON warehouse."DimOrganization" ("isCurrent", "countryCode");
CREATE TABLE warehouse."DimClient" (
 "clientKey" text PRIMARY KEY, "sourceClientId" text NOT NULL, "clientName" text NOT NULL, "clientType" text, "countryCode" text,
 industry text, "validFrom" timestamp(3) NOT NULL, "validTo" timestamp(3), "isCurrent" boolean NOT NULL DEFAULT true,
 CONSTRAINT "DimClient_validity_check" CHECK ("validTo" IS NULL OR "validTo" >= "validFrom")
);
CREATE UNIQUE INDEX "DimClient_source_valid_key" ON warehouse."DimClient" ("sourceClientId", "validFrom");
CREATE INDEX "DimClient_current_industry_idx" ON warehouse."DimClient" ("isCurrent", industry);
CREATE TABLE warehouse."DimProduct" (
 "productKey" text PRIMARY KEY, "sourceProductId" text NOT NULL, "productName" text NOT NULL, "productType" text, category text,
 "validFrom" timestamp(3) NOT NULL, "validTo" timestamp(3), "isCurrent" boolean NOT NULL DEFAULT true,
 CONSTRAINT "DimProduct_validity_check" CHECK ("validTo" IS NULL OR "validTo" >= "validFrom")
);
CREATE UNIQUE INDEX "DimProduct_source_valid_key" ON warehouse."DimProduct" ("sourceProductId", "validFrom");
CREATE INDEX "DimProduct_current_category_idx" ON warehouse."DimProduct" ("isCurrent", category);
CREATE TABLE warehouse."DimProvider" (
 "providerKey" text PRIMARY KEY, "providerCode" text NOT NULL UNIQUE, "providerName" text NOT NULL, "providerType" text NOT NULL, "regionCode" text
);
CREATE TABLE warehouse."DimActor" (
 "actorKey" text PRIMARY KEY, "sourceActorId" text NOT NULL, "actorType" text NOT NULL, "displayName" text NOT NULL,
 "roleName" text, "departmentId" text, "officeId" text, "validFrom" timestamp(3) NOT NULL, "validTo" timestamp(3),
 "isCurrent" boolean NOT NULL DEFAULT true, CONSTRAINT "DimActor_validity_check" CHECK ("validTo" IS NULL OR "validTo" >= "validFrom")
);
CREATE UNIQUE INDEX "DimActor_source_valid_key" ON warehouse."DimActor" ("sourceActorId", "actorType", "validFrom");
CREATE INDEX "DimActor_current_org_idx" ON warehouse."DimActor" ("isCurrent", "actorType", "departmentId");

CREATE TABLE warehouse."FactFinanceTransaction" (
 id text PRIMARY KEY, "sourceSystem" text NOT NULL, "sourceTransactionId" text NOT NULL,
 "dateKey" integer NOT NULL REFERENCES warehouse."DimDate"("dateKey"), "organizationKey" text REFERENCES warehouse."DimOrganization"("organizationKey"),
 "clientKey" text REFERENCES warehouse."DimClient"("clientKey"), "providerKey" text REFERENCES warehouse."DimProvider"("providerKey"),
 "transactionType" text NOT NULL, status text NOT NULL, "currencyCode" text NOT NULL, "grossAmount" numeric(20,6) NOT NULL,
 "feeAmount" numeric(20,6) NOT NULL DEFAULT 0, "netAmount" numeric(20,6) NOT NULL,
 "loadBatchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id), "recordedAt" timestamp(3) NOT NULL DEFAULT now(),
 CONSTRAINT "FactFinanceTransaction_amounts_check" CHECK ("grossAmount" >= 0 AND "feeAmount" >= 0 AND "currencyCode" ~ '^[A-Z]{3}$')
);
CREATE UNIQUE INDEX "FactFinanceTransaction_source_key" ON warehouse."FactFinanceTransaction" ("sourceSystem", "sourceTransactionId");
CREATE INDEX "FactFinanceTransaction_date_provider_idx" ON warehouse."FactFinanceTransaction" ("dateKey", "providerKey", status);
CREATE INDEX "FactFinanceTransaction_client_date_idx" ON warehouse."FactFinanceTransaction" ("clientKey", "dateKey");
CREATE TABLE warehouse."FactSalesOpportunitySnapshot" (
 id text PRIMARY KEY, "sourceOpportunityId" text NOT NULL, "snapshotDateKey" integer NOT NULL REFERENCES warehouse."DimDate"("dateKey"),
 "organizationKey" text REFERENCES warehouse."DimOrganization"("organizationKey"), "clientKey" text REFERENCES warehouse."DimClient"("clientKey"),
 "ownerActorKey" text REFERENCES warehouse."DimActor"("actorKey"), stage text NOT NULL, status text NOT NULL, "probabilityPct" numeric(7,4),
 "expectedAmount" numeric(20,6), "currencyCode" text, "daysOpen" integer NOT NULL, "loadBatchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id),
 CONSTRAINT "FactSalesOpportunitySnapshot_probability_check" CHECK ("probabilityPct" IS NULL OR ("probabilityPct" >= 0 AND "probabilityPct" <= 100)),
 CONSTRAINT "FactSalesOpportunitySnapshot_days_check" CHECK ("daysOpen" >= 0)
);
CREATE UNIQUE INDEX "FactSalesOpportunitySnapshot_source_date_key" ON warehouse."FactSalesOpportunitySnapshot" ("sourceOpportunityId", "snapshotDateKey");
CREATE INDEX "FactSalesOpportunitySnapshot_pipeline_idx" ON warehouse."FactSalesOpportunitySnapshot" ("snapshotDateKey", stage, status);
CREATE TABLE warehouse."FactProjectSnapshot" (
 id text PRIMARY KEY, "sourceProjectId" text NOT NULL, "snapshotDateKey" integer NOT NULL REFERENCES warehouse."DimDate"("dateKey"),
 "organizationKey" text REFERENCES warehouse."DimOrganization"("organizationKey"), "clientKey" text REFERENCES warehouse."DimClient"("clientKey"),
 "ownerActorKey" text REFERENCES warehouse."DimActor"("actorKey"), status text NOT NULL, "completionPct" numeric(7,4),
 "budgetAmount" numeric(20,6), "actualAmount" numeric(20,6), "currencyCode" text, "isAtRisk" boolean NOT NULL, "isOverdue" boolean NOT NULL,
 "loadBatchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id),
 CONSTRAINT "FactProjectSnapshot_completion_check" CHECK ("completionPct" IS NULL OR ("completionPct" >= 0 AND "completionPct" <= 100))
);
CREATE UNIQUE INDEX "FactProjectSnapshot_source_date_key" ON warehouse."FactProjectSnapshot" ("sourceProjectId", "snapshotDateKey");
CREATE INDEX "FactProjectSnapshot_health_idx" ON warehouse."FactProjectSnapshot" ("snapshotDateKey", status, "isAtRisk", "isOverdue");
CREATE TABLE warehouse."FactBooking" (
 id text PRIMARY KEY, "sourceBookingId" text NOT NULL UNIQUE, "submittedDateKey" integer NOT NULL REFERENCES warehouse."DimDate"("dateKey"),
 "organizationKey" text REFERENCES warehouse."DimOrganization"("organizationKey"), "clientKey" text REFERENCES warehouse."DimClient"("clientKey"),
 "productKey" text REFERENCES warehouse."DimProduct"("productKey"), status text NOT NULL, "projectType" text,
 "quotedAmount" numeric(20,6), "currencyCode" text, "leadTimeDays" integer, "loadBatchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id)
);
CREATE INDEX "FactBooking_date_status_idx" ON warehouse."FactBooking" ("submittedDateKey", status, "projectType");
CREATE TABLE warehouse."FactCommunicationDelivery" (
 id text PRIMARY KEY, "sourceSystem" text NOT NULL, "sourceMessageId" text NOT NULL,
 "dateKey" integer NOT NULL REFERENCES warehouse."DimDate"("dateKey"), "organizationKey" text REFERENCES warehouse."DimOrganization"("organizationKey"),
 "actorKey" text REFERENCES warehouse."DimActor"("actorKey"), "providerKey" text REFERENCES warehouse."DimProvider"("providerKey"),
 channel text NOT NULL, direction text NOT NULL, "deliveryStatus" text NOT NULL, "segmentCount" integer NOT NULL DEFAULT 1,
 "responseMs" bigint, "loadBatchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id),
 CONSTRAINT "FactCommunicationDelivery_segment_check" CHECK ("segmentCount" > 0),
 CONSTRAINT "FactCommunicationDelivery_response_check" CHECK ("responseMs" IS NULL OR "responseMs" >= 0)
);
CREATE UNIQUE INDEX "FactCommunicationDelivery_source_key" ON warehouse."FactCommunicationDelivery" ("sourceSystem", "sourceMessageId");
CREATE INDEX "FactCommunicationDelivery_date_channel_idx" ON warehouse."FactCommunicationDelivery" ("dateKey", channel, direction, "deliveryStatus");
CREATE TABLE warehouse."FactWorkforceDaily" (
 id text PRIMARY KEY, "dateKey" integer NOT NULL REFERENCES warehouse."DimDate"("dateKey"),
 "organizationKey" text NOT NULL REFERENCES warehouse."DimOrganization"("organizationKey"), "actorKey" text NOT NULL REFERENCES warehouse."DimActor"("actorKey"),
 "attendanceStatus" text, "scheduledMinutes" integer NOT NULL DEFAULT 0, "workedMinutes" integer NOT NULL DEFAULT 0,
 "leaveMinutes" integer NOT NULL DEFAULT 0, "assignedWorkItems" integer NOT NULL DEFAULT 0, "completedWorkItems" integer NOT NULL DEFAULT 0,
 "loadBatchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id),
 CONSTRAINT "FactWorkforceDaily_counts_check" CHECK ("scheduledMinutes" >= 0 AND "workedMinutes" >= 0 AND "leaveMinutes" >= 0 AND "assignedWorkItems" >= 0 AND "completedWorkItems" >= 0)
);
CREATE UNIQUE INDEX "FactWorkforceDaily_grain_key" ON warehouse."FactWorkforceDaily" ("dateKey", "organizationKey", "actorKey");

-- AngiSoft Technologies is the owning legal entity; registration/tax identifiers remain unset until entered by the owner.
INSERT INTO organization."LegalEntity" (id, "legalName", "displayName", "countryCode", "baseCurrency", status, "createdAt", "updatedAt")
VALUES ('angisoft-technologies', 'AngiSoft Technologies', 'AngiSoft Technologies', 'KE', 'KES', 'ACTIVE', now(), now())
ON CONFLICT (id) DO NOTHING;
INSERT INTO warehouse."DimOrganization" ("organizationKey", "legalEntityId", "legalEntityName", "countryCode", "validFrom", "isCurrent")
VALUES ('org:angisoft-technologies', 'angisoft-technologies', 'AngiSoft Technologies', 'KE', now(), true)
ON CONFLICT ("organizationKey") DO NOTHING;

-- Initial, repeatable warehouse population from the normalized operational sources.
INSERT INTO warehouse."DimClient" ("clientKey", "sourceClientId", "clientName", "countryCode", "validFrom", "isCurrent")
SELECT 'client:' || id, id, name, CASE WHEN location ~ '^[A-Z]{2}$' THEN location ELSE NULL END, "createdAt", true
FROM core."Client" ON CONFLICT ("sourceClientId", "validFrom") DO NOTHING;
INSERT INTO warehouse."DimProduct" ("productKey", "sourceProductId", "productName", "productType", category, "validFrom", "isCurrent")
SELECT 'product:' || id, id, name, status::text, category, "createdAt", true
FROM content."Product" ON CONFLICT ("sourceProductId", "validFrom") DO NOTHING;
INSERT INTO warehouse."DimActor" ("actorKey", "sourceActorId", "actorType", "displayName", "roleName", "validFrom", "isCurrent")
SELECT 'employee:' || id, id, 'EMPLOYEE', concat_ws(' ', "firstName", "lastName"), role::text, "createdAt", true
FROM identity."Employee"
UNION ALL
SELECT 'agent:' || id, id, 'AI_AGENT', name, role, "createdAt", true FROM system."Agent"
ON CONFLICT ("sourceActorId", "actorType", "validFrom") DO NOTHING;
INSERT INTO warehouse."DimProvider" ("providerKey", "providerCode", "providerName", "providerType", "regionCode")
SELECT 'provider:' || upper(regexp_replace(provider, '[^A-Za-z0-9]+', '-', 'g')), upper(provider), initcap(provider), 'PAYMENT',
       CASE WHEN upper(provider) IN ('MPESA','PAYHERO') THEN 'KE' ELSE 'INTL' END
FROM finance."FinanceTransaction" WHERE provider IS NOT NULL
UNION ALL SELECT 'provider:ZOHO', 'ZOHO', 'Zoho Mail', 'COMMUNICATIONS', 'INTL'
UNION ALL SELECT 'provider:WHATSAPP', 'WHATSAPP', 'WhatsApp', 'COMMUNICATIONS', 'INTL'
UNION ALL SELECT 'provider:META', 'META', 'Meta Graph API', 'COMMUNICATIONS', 'INTL'
UNION ALL SELECT 'provider:TELEGRAM', 'TELEGRAM', 'Telegram', 'COMMUNICATIONS', 'INTL'
ON CONFLICT ("providerCode") DO NOTHING;
INSERT INTO warehouse."LoadBatch" (id, "subjectArea", "sourceSystem", status, "completedAt", "rowsRead", "rowsInserted")
SELECT 'bootstrap-finance-v1', 'FINANCE', 'AngiSoft PostgreSQL', 'SUCCEEDED', now(), count(*), 0 FROM finance."FinanceTransaction"
ON CONFLICT (id) DO NOTHING;
INSERT INTO warehouse."FactFinanceTransaction" (id, "sourceSystem", "sourceTransactionId", "dateKey", "organizationKey", "providerKey", "transactionType", status, "currencyCode", "grossAmount", "feeAmount", "netAmount", "loadBatchId", "recordedAt")
SELECT 'finance:' || ft.id, 'AngiSoft', ft.id, to_char(ft."occurredAt"::date, 'YYYYMMDD')::integer, 'org:angisoft-technologies',
       dp."providerKey", ft."transactionType", upper(ft.status), upper(ft.currency), abs(ft.amount), abs(ft.fee),
       CASE WHEN ft.net = 0 THEN abs(ft.amount) - abs(ft.fee) ELSE abs(ft.net) END, 'bootstrap-finance-v1', ft."occurredAt"
FROM finance."FinanceTransaction" ft
JOIN warehouse."DimDate" dd ON dd."dateKey" = to_char(ft."occurredAt"::date, 'YYYYMMDD')::integer
LEFT JOIN warehouse."DimProvider" dp ON dp."providerCode" = upper(ft.provider)
ON CONFLICT ("sourceSystem", "sourceTransactionId") DO NOTHING;
UPDATE warehouse."LoadBatch" SET "rowsInserted" = (SELECT count(*) FROM warehouse."FactFinanceTransaction" WHERE "loadBatchId"='bootstrap-finance-v1') WHERE id='bootstrap-finance-v1';
INSERT INTO warehouse."LoadBatch" (id, "subjectArea", "sourceSystem", status, "completedAt", "rowsRead", "rowsInserted")
SELECT 'bootstrap-sales-v1', 'SALES', 'AngiSoft PostgreSQL', 'SUCCEEDED', now(), count(*), 0 FROM crm."Opportunity"
ON CONFLICT (id) DO NOTHING;
INSERT INTO warehouse."FactSalesOpportunitySnapshot" (id, "sourceOpportunityId", "snapshotDateKey", "organizationKey", "clientKey", "ownerActorKey", stage, status, "probabilityPct", "expectedAmount", "currencyCode", "daysOpen", "loadBatchId")
SELECT 'opportunity:' || o.id || ':' || to_char(current_date, 'YYYYMMDD'), o.id, to_char(current_date, 'YYYYMMDD')::integer, 'org:angisoft-technologies',
       dc."clientKey", da."actorKey", o.stage, 'OPEN', o.probability, o.value, upper(o.currency),
       greatest(0, current_date - o."createdAt"::date), 'bootstrap-sales-v1'
FROM crm."Opportunity" o JOIN warehouse."DimDate" dd ON dd."calendarDate" = current_date
LEFT JOIN warehouse."DimClient" dc ON dc."sourceClientId" = o."clientId" AND dc."isCurrent"
LEFT JOIN warehouse."DimActor" da ON da."sourceActorId" = o."assignedToId" AND da."actorType" = 'EMPLOYEE' AND da."isCurrent"
ON CONFLICT ("sourceOpportunityId", "snapshotDateKey") DO NOTHING;
UPDATE warehouse."LoadBatch" SET "rowsInserted" = (SELECT count(*) FROM warehouse."FactSalesOpportunitySnapshot" WHERE "loadBatchId"='bootstrap-sales-v1') WHERE id='bootstrap-sales-v1';
INSERT INTO warehouse."LoadBatch" (id, "subjectArea", "sourceSystem", status, "completedAt", "rowsRead", "rowsInserted")
SELECT 'bootstrap-bookings-v1', 'BOOKINGS', 'AngiSoft PostgreSQL', 'SUCCEEDED', now(), count(*), 0 FROM bookings."Booking"
ON CONFLICT (id) DO NOTHING;
INSERT INTO warehouse."FactBooking" (id, "sourceBookingId", "submittedDateKey", "organizationKey", "clientKey", "productKey", status, "projectType", "quotedAmount", "currencyCode", "loadBatchId")
SELECT 'booking:' || b.id, b.id, to_char(coalesce(b."submittedAt", b."createdAt")::date, 'YYYYMMDD')::integer, 'org:angisoft-technologies',
       dc."clientKey", pd."productKey", b.status::text, b."projectType"::text, b."quotedAmount", upper(coalesce(b."quotedCurrency", b.currency)), 'bootstrap-bookings-v1'
FROM bookings."Booking" b JOIN warehouse."DimDate" dd ON dd."dateKey" = to_char(coalesce(b."submittedAt", b."createdAt")::date, 'YYYYMMDD')::integer
LEFT JOIN core."Client" c ON c.id = b."clientId"
LEFT JOIN warehouse."DimClient" dc ON dc."sourceClientId" = c.id AND dc."isCurrent"
LEFT JOIN content."Product" p ON p.slug = b."productSlug"
LEFT JOIN warehouse."DimProduct" pd ON pd."sourceProductId" = p.id AND pd."isCurrent"
ON CONFLICT ("sourceBookingId") DO NOTHING;
UPDATE warehouse."LoadBatch" SET "rowsInserted" = (SELECT count(*) FROM warehouse."FactBooking" WHERE "loadBatchId"='bootstrap-bookings-v1') WHERE id='bootstrap-bookings-v1';
INSERT INTO warehouse."LoadBatch" (id, "subjectArea", "sourceSystem", status, "completedAt", "rowsRead", "rowsInserted")
SELECT 'bootstrap-projects-v1', 'PROJECTS', 'AngiSoft PostgreSQL', 'SUCCEEDED', now(), count(*), 0 FROM projects."ClientProject"
ON CONFLICT (id) DO NOTHING;
INSERT INTO warehouse."FactProjectSnapshot" (id, "sourceProjectId", "snapshotDateKey", "organizationKey", "clientKey", "ownerActorKey", status, "completionPct", "isAtRisk", "isOverdue", "loadBatchId")
SELECT 'client-project:' || cp.id || ':' || to_char(current_date, 'YYYYMMDD'), cp.id, to_char(current_date, 'YYYYMMDD')::integer, 'org:angisoft-technologies',
       dc."clientKey", da."actorKey", cp.status::text, cp.progress,
       (cp.status::text IN ('PAUSED','BLOCKED')),
       (cp."dueAt" IS NOT NULL AND cp."dueAt"::date < current_date AND cp.status::text NOT IN ('COMPLETED','DELIVERED','CANCELLED')),
       'bootstrap-projects-v1'
FROM projects."ClientProject" cp JOIN warehouse."DimDate" dd ON dd."calendarDate" = current_date
LEFT JOIN warehouse."DimClient" dc ON dc."sourceClientId" = cp."clientId" AND dc."isCurrent"
LEFT JOIN warehouse."DimActor" da ON da."sourceActorId" = cp."ownerId" AND da."actorType" = 'EMPLOYEE' AND da."isCurrent"
ON CONFLICT ("sourceProjectId", "snapshotDateKey") DO NOTHING;
UPDATE warehouse."LoadBatch" SET "rowsInserted" = (SELECT count(*) FROM warehouse."FactProjectSnapshot" WHERE "loadBatchId"='bootstrap-projects-v1') WHERE id='bootstrap-projects-v1';

INSERT INTO warehouse."LoadBatch" (id, "subjectArea", "sourceSystem", status, "completedAt", "rowsRead")
SELECT 'bootstrap-communications-v1', 'COMMUNICATIONS', 'AngiSoft provider workspaces', 'SUCCEEDED', now(),
 (SELECT count(*) FROM communications_zoho."ZohoMessage") + (SELECT count(*) FROM communications_whatsapp."WhatsAppMessage") +
 (SELECT count(*) FROM communications_meta."MetaDirectMessage") + (SELECT count(*) FROM communications_telegram."TelegramMessage")
ON CONFLICT (id) DO NOTHING;
INSERT INTO warehouse."FactCommunicationDelivery" (id, "sourceSystem", "sourceMessageId", "dateKey", "organizationKey", "providerKey", channel, direction, "deliveryStatus", "loadBatchId")
SELECT source_system || ':' || message_id, source_system, message_id, to_char(event_at::date, 'YYYYMMDD')::integer,
       'org:angisoft-technologies', provider_key, channel, direction, status, 'bootstrap-communications-v1'
FROM (
 SELECT 'ZOHO'::text AS source_system, m.id AS message_id, coalesce(m."receivedAt", m."sentAt", m."createdAt") AS event_at,
        'provider:ZOHO'::text AS provider_key, 'EMAIL'::text AS channel,
        CASE WHEN m."fromAddress" IS NULL THEN 'OUTBOUND' ELSE 'INBOUND' END::text AS direction, m."syncStatus"::text AS status
 FROM communications_zoho."ZohoMessage" m
 UNION ALL
 SELECT 'WHATSAPP', m.id, coalesce(m."sentAt", m."createdAt"), 'provider:WHATSAPP', 'WHATSAPP', m.direction, m.status
 FROM communications_whatsapp."WhatsAppMessage" m
 UNION ALL
 SELECT 'META-' || upper(m.network), m.id, coalesce(m."sentAt", m."createdAt"), 'provider:META', upper(m.network), m.direction, m.status
 FROM communications_meta."MetaDirectMessage" m
 UNION ALL
 SELECT 'TELEGRAM', m.id, coalesce(m."sentAt", m."createdAt"), 'provider:TELEGRAM', 'TELEGRAM', m.direction, 'SENT'
 FROM communications_telegram."TelegramMessage" m
) messages
JOIN warehouse."DimDate" d ON d."dateKey" = to_char(event_at::date, 'YYYYMMDD')::integer
ON CONFLICT ("sourceSystem", "sourceMessageId") DO NOTHING;
UPDATE warehouse."LoadBatch" SET "rowsInserted" = (SELECT count(*) FROM warehouse."FactCommunicationDelivery" WHERE "loadBatchId"='bootstrap-communications-v1') WHERE id='bootstrap-communications-v1';
INSERT INTO warehouse."LoadBatch" (id, "subjectArea", "sourceSystem", status, "completedAt", "rowsRead")
SELECT 'bootstrap-workforce-v1', 'WORKFORCE', 'AngiSoft identity and AI workforce', 'SUCCEEDED', now(),
 (SELECT count(*) FROM people."AttendanceRecord") + (SELECT count(*) FROM system."AgentRun")
ON CONFLICT (id) DO NOTHING;
INSERT INTO warehouse."FactWorkforceDaily" (id, "dateKey", "organizationKey", "actorKey", "attendanceStatus", "scheduledMinutes", "workedMinutes", "leaveMinutes", "assignedWorkItems", "completedWorkItems", "loadBatchId")
SELECT 'attendance:' || a."employeeId" || ':' || to_char(a.work_date, 'YYYYMMDD'), to_char(a.work_date, 'YYYYMMDD')::integer,
       'org:angisoft-technologies', 'employee:' || a."employeeId", a.status, 0,
       CASE WHEN a."checkInAt" IS NOT NULL AND a."checkOutAt" IS NOT NULL THEN greatest(0, extract(epoch FROM (a."checkOutAt" - a."checkInAt")) / 60)::integer ELSE 0 END,
       0, 0, 0, 'bootstrap-workforce-v1'
FROM (SELECT "employeeId", "workDate"::date AS work_date, min(status) AS status, min("checkInAt") AS "checkInAt", max("checkOutAt") AS "checkOutAt"
      FROM people."AttendanceRecord" GROUP BY "employeeId", "workDate"::date) a
JOIN warehouse."DimDate" d ON d."dateKey" = to_char(a.work_date, 'YYYYMMDD')::integer
JOIN warehouse."DimActor" actor ON actor."sourceActorId" = a."employeeId" AND actor."actorType" = 'EMPLOYEE' AND actor."isCurrent"
JOIN warehouse."DimOrganization" org ON org."organizationKey" = 'org:angisoft-technologies'
ON CONFLICT ("dateKey", "organizationKey", "actorKey") DO NOTHING;
INSERT INTO warehouse."FactWorkforceDaily" (id, "dateKey", "organizationKey", "actorKey", "attendanceStatus", "assignedWorkItems", "completedWorkItems", "loadBatchId")
SELECT 'agent-work:' || r."agentId" || ':' || to_char(r.work_date, 'YYYYMMDD'), to_char(r.work_date, 'YYYYMMDD')::integer,
       'org:angisoft-technologies', 'agent:' || r."agentId", 'ACTIVE', count(*), count(*) FILTER (WHERE r.status = 'completed'), 'bootstrap-workforce-v1'
FROM (SELECT "agentId", "startedAt"::date AS work_date, status FROM system."AgentRun") r
JOIN warehouse."DimDate" d ON d."dateKey" = to_char(r.work_date, 'YYYYMMDD')::integer
JOIN warehouse."DimActor" actor ON actor."sourceActorId" = r."agentId" AND actor."actorType" = 'AI_AGENT' AND actor."isCurrent"
JOIN warehouse."DimOrganization" org ON org."organizationKey" = 'org:angisoft-technologies'
GROUP BY r."agentId", r.work_date
ON CONFLICT ("dateKey", "organizationKey", "actorKey") DO NOTHING;
UPDATE warehouse."LoadBatch" SET "rowsInserted" = (SELECT count(*) FROM warehouse."FactWorkforceDaily" WHERE "loadBatchId"='bootstrap-workforce-v1') WHERE id='bootstrap-workforce-v1';

CREATE TABLE warehouse."FactInvoiceSnapshot" (
 id text PRIMARY KEY, "sourceInvoiceId" text NOT NULL, "snapshotDateKey" integer NOT NULL REFERENCES warehouse."DimDate"("dateKey"),
 "issueDateKey" integer REFERENCES warehouse."DimDate"("dateKey"), "dueDateKey" integer REFERENCES warehouse."DimDate"("dateKey"),
 "organizationKey" text REFERENCES warehouse."DimOrganization"("organizationKey"), "clientKey" text REFERENCES warehouse."DimClient"("clientKey"),
 status text NOT NULL, "currencyCode" text NOT NULL, "totalAmount" numeric(20,6) NOT NULL, "paidAmount" numeric(20,6) NOT NULL,
 "balanceDue" numeric(20,6) NOT NULL, "daysOverdue" integer NOT NULL, "loadBatchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id),
 CONSTRAINT "FactInvoiceSnapshot_amounts_check" CHECK ("totalAmount" >= 0 AND "paidAmount" >= 0 AND "balanceDue" >= 0 AND "daysOverdue" >= 0)
);
CREATE UNIQUE INDEX "FactInvoiceSnapshot_source_date_key" ON warehouse."FactInvoiceSnapshot" ("sourceInvoiceId", "snapshotDateKey");
CREATE INDEX "FactInvoiceSnapshot_receivables_idx" ON warehouse."FactInvoiceSnapshot" ("snapshotDateKey", status, "dueDateKey");
CREATE TABLE warehouse."FactLeadSnapshot" (
 id text PRIMARY KEY, "sourceLeadId" text NOT NULL, "snapshotDateKey" integer NOT NULL REFERENCES warehouse."DimDate"("dateKey"),
 "organizationKey" text REFERENCES warehouse."DimOrganization"("organizationKey"), "ownerActorKey" text REFERENCES warehouse."DimActor"("actorKey"),
 source text, stage text NOT NULL, status text NOT NULL, "expectedAmount" numeric(20,6), "currencyCode" text, "daysOpen" integer NOT NULL,
 "loadBatchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id), CONSTRAINT "FactLeadSnapshot_days_check" CHECK ("daysOpen" >= 0)
);
CREATE UNIQUE INDEX "FactLeadSnapshot_source_date_key" ON warehouse."FactLeadSnapshot" ("sourceLeadId", "snapshotDateKey");
CREATE INDEX "FactLeadSnapshot_funnel_idx" ON warehouse."FactLeadSnapshot" ("snapshotDateKey", source, stage, status);
CREATE TABLE warehouse."FactSupportTicket" (
 id text PRIMARY KEY, "sourceTicketId" text NOT NULL UNIQUE, "createdDateKey" integer NOT NULL REFERENCES warehouse."DimDate"("dateKey"),
 "resolvedDateKey" integer REFERENCES warehouse."DimDate"("dateKey"), "organizationKey" text REFERENCES warehouse."DimOrganization"("organizationKey"),
 "clientKey" text REFERENCES warehouse."DimClient"("clientKey"), priority text NOT NULL, status text NOT NULL, "isSlaBreached" boolean NOT NULL,
 "resolutionMinutes" bigint, "loadBatchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id),
 CONSTRAINT "FactSupportTicket_resolution_check" CHECK ("resolutionMinutes" IS NULL OR "resolutionMinutes" >= 0)
);
CREATE INDEX "FactSupportTicket_operations_idx" ON warehouse."FactSupportTicket" ("createdDateKey", priority, status, "isSlaBreached");
CREATE TABLE warehouse."FactAgentRun" (
 id text PRIMARY KEY, "sourceRunId" text NOT NULL UNIQUE, "dateKey" integer NOT NULL REFERENCES warehouse."DimDate"("dateKey"),
 "organizationKey" text REFERENCES warehouse."DimOrganization"("organizationKey"), "actorKey" text REFERENCES warehouse."DimActor"("actorKey"),
 "agentKey" text NOT NULL, "trigger" text NOT NULL, status text NOT NULL, "durationMs" bigint, "hasError" boolean NOT NULL,
 "loadBatchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id), CONSTRAINT "FactAgentRun_duration_check" CHECK ("durationMs" IS NULL OR "durationMs" >= 0)
);
CREATE INDEX "FactAgentRun_agent_status_idx" ON warehouse."FactAgentRun" ("dateKey", "agentKey", status);
CREATE TABLE warehouse."FactMetaPostPerformance" (
 id text PRIMARY KEY, "sourceSnapshotId" text NOT NULL UNIQUE, "dateKey" integer NOT NULL REFERENCES warehouse."DimDate"("dateKey"),
 "organizationKey" text REFERENCES warehouse."DimOrganization"("organizationKey"), network text NOT NULL, "postId" text NOT NULL,
 impressions bigint NOT NULL, reach bigint NOT NULL, likes bigint NOT NULL, comments bigint NOT NULL, shares bigint NOT NULL, saves bigint NOT NULL, clicks bigint NOT NULL,
 "loadBatchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id),
 CONSTRAINT "FactMetaPostPerformance_counts_check" CHECK (impressions >= 0 AND reach >= 0 AND likes >= 0 AND comments >= 0 AND shares >= 0 AND saves >= 0 AND clicks >= 0)
);
CREATE INDEX "FactMetaPostPerformance_date_network_idx" ON warehouse."FactMetaPostPerformance" ("dateKey", network, "postId");
CREATE TABLE warehouse."FactWebTrafficDaily" (
 id text PRIMARY KEY, "dateKey" integer NOT NULL REFERENCES warehouse."DimDate"("dateKey"),
 "organizationKey" text REFERENCES warehouse."DimOrganization"("organizationKey"), path text NOT NULL, "referrerHost" text,
 "viewCount" bigint NOT NULL, "sessionCount" bigint NOT NULL, "loadBatchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id),
 CONSTRAINT "FactWebTrafficDaily_counts_check" CHECK ("viewCount" >= 0 AND "sessionCount" >= 0)
);
CREATE UNIQUE INDEX "FactWebTrafficDaily_grain_key" ON warehouse."FactWebTrafficDaily" ("dateKey", path, "referrerHost") NULLS NOT DISTINCT;
CREATE INDEX "FactWebTrafficDaily_popular_idx" ON warehouse."FactWebTrafficDaily" ("dateKey", "viewCount");
CREATE TABLE warehouse."FactSecurityDaily" (
 id text PRIMARY KEY, "dateKey" integer NOT NULL REFERENCES warehouse."DimDate"("dateKey"),
 "organizationKey" text REFERENCES warehouse."DimOrganization"("organizationKey"), "actorRole" text, action text NOT NULL,
 entity text NOT NULL, "eventCount" bigint NOT NULL, "loadBatchId" text NOT NULL REFERENCES warehouse."LoadBatch"(id),
 CONSTRAINT "FactSecurityDaily_count_check" CHECK ("eventCount" >= 0)
);
CREATE INDEX "FactSecurityDaily_action_idx" ON warehouse."FactSecurityDaily" ("dateKey", action, entity);

INSERT INTO warehouse."LoadBatch" (id, "subjectArea", "sourceSystem", status, "completedAt", "rowsRead")
SELECT 'bootstrap-crm-v1', 'CRM', 'AngiSoft PostgreSQL', 'SUCCEEDED', now(), (SELECT count(*) FROM crm."Lead") + (SELECT count(*) FROM crm."Invoice") + (SELECT count(*) FROM crm."SupportTicket")
ON CONFLICT (id) DO NOTHING;
INSERT INTO warehouse."FactLeadSnapshot" (id, "sourceLeadId", "snapshotDateKey", "organizationKey", "ownerActorKey", source, stage, status, "expectedAmount", "currencyCode", "daysOpen", "loadBatchId")
SELECT 'lead:' || l.id || ':' || to_char(current_date, 'YYYYMMDD'), l.id, to_char(current_date, 'YYYYMMDD')::integer, 'org:angisoft-technologies', actor."actorKey",
       l.source, l.stage, l.status, l.value, upper(l.currency), greatest(0, current_date-l."createdAt"::date), 'bootstrap-crm-v1'
FROM crm."Lead" l JOIN warehouse."DimDate" d ON d."calendarDate"=current_date
LEFT JOIN warehouse."DimActor" actor ON actor."sourceActorId"=l."assignedToId" AND actor."actorType"='EMPLOYEE' AND actor."isCurrent"
ON CONFLICT ("sourceLeadId", "snapshotDateKey") DO NOTHING;
INSERT INTO warehouse."FactInvoiceSnapshot" (id, "sourceInvoiceId", "snapshotDateKey", "issueDateKey", "dueDateKey", "organizationKey", "clientKey", status, "currencyCode", "totalAmount", "paidAmount", "balanceDue", "daysOverdue", "loadBatchId")
SELECT 'invoice:' || i.id || ':' || to_char(current_date, 'YYYYMMDD'), i.id, to_char(current_date, 'YYYYMMDD')::integer,
       CASE WHEN i."issuedAt" IS NULL THEN NULL ELSE to_char(i."issuedAt"::date, 'YYYYMMDD')::integer END,
       CASE WHEN i."dueAt" IS NULL THEN NULL ELSE to_char(i."dueAt"::date, 'YYYYMMDD')::integer END,
       'org:angisoft-technologies', dc."clientKey", i.status, upper(i.currency), i.total, i."amountPaid", greatest(0, i."balanceDue"),
       CASE WHEN i."dueAt" IS NOT NULL AND i."dueAt"::date < current_date AND i."balanceDue" > 0 THEN current_date-i."dueAt"::date ELSE 0 END,
       'bootstrap-crm-v1'
FROM crm."Invoice" i JOIN warehouse."DimDate" today ON today."calendarDate"=current_date
LEFT JOIN warehouse."DimClient" dc ON dc."sourceClientId"=i."clientId" AND dc."isCurrent"
LEFT JOIN warehouse."DimDate" issued ON issued."calendarDate"=i."issuedAt"::date
LEFT JOIN warehouse."DimDate" due ON due."calendarDate"=i."dueAt"::date
ON CONFLICT ("sourceInvoiceId", "snapshotDateKey") DO NOTHING;
INSERT INTO warehouse."FactSupportTicket" (id, "sourceTicketId", "createdDateKey", "resolvedDateKey", "organizationKey", "clientKey", priority, status, "isSlaBreached", "resolutionMinutes", "loadBatchId")
SELECT 'ticket:' || t.id, t.id, to_char(t."createdAt"::date, 'YYYYMMDD')::integer,
       CASE WHEN t.status IN ('closed','resolved','complete') THEN to_char(t."updatedAt"::date, 'YYYYMMDD')::integer ELSE NULL END,
       'org:angisoft-technologies', dc."clientKey", t.priority, t.status, (t."slaBreachedAt" IS NOT NULL),
       CASE WHEN t.status IN ('closed','resolved','complete') THEN greatest(0, extract(epoch FROM (t."updatedAt"-t."createdAt"))/60)::bigint ELSE NULL END,
       'bootstrap-crm-v1'
FROM crm."SupportTicket" t JOIN warehouse."DimDate" created ON created."dateKey"=to_char(t."createdAt"::date, 'YYYYMMDD')::integer
LEFT JOIN warehouse."DimDate" resolved ON resolved."dateKey"=to_char(t."updatedAt"::date, 'YYYYMMDD')::integer
LEFT JOIN warehouse."DimClient" dc ON dc."sourceClientId"=t."clientId" AND dc."isCurrent"
ON CONFLICT ("sourceTicketId") DO NOTHING;
UPDATE warehouse."LoadBatch" SET "rowsInserted" = (SELECT count(*) FROM warehouse."FactLeadSnapshot" WHERE "loadBatchId"='bootstrap-crm-v1') + (SELECT count(*) FROM warehouse."FactInvoiceSnapshot" WHERE "loadBatchId"='bootstrap-crm-v1') + (SELECT count(*) FROM warehouse."FactSupportTicket" WHERE "loadBatchId"='bootstrap-crm-v1') WHERE id='bootstrap-crm-v1';
INSERT INTO warehouse."LoadBatch" (id, "subjectArea", "sourceSystem", status, "completedAt", "rowsRead")
SELECT 'bootstrap-ai-v1', 'AI_WORKFORCE', 'AngiSoft AI workforce', 'SUCCEEDED', now(), count(*) FROM system."AgentRun"
ON CONFLICT (id) DO NOTHING;
INSERT INTO warehouse."FactAgentRun" (id, "sourceRunId", "dateKey", "organizationKey", "actorKey", "agentKey", "trigger", status, "durationMs", "hasError", "loadBatchId")
SELECT 'agent-run:' || r.id, r.id, to_char(r."startedAt"::date, 'YYYYMMDD')::integer, 'org:angisoft-technologies', actor."actorKey",
       r."agentKey", r."trigger", r.status, CASE WHEN r."finishedAt" IS NOT NULL THEN greatest(0, extract(epoch FROM (r."finishedAt"-r."startedAt"))*1000)::bigint ELSE NULL END,
       (r.error IS NOT NULL), 'bootstrap-ai-v1'
FROM system."AgentRun" r JOIN warehouse."DimDate" d ON d."dateKey"=to_char(r."startedAt"::date, 'YYYYMMDD')::integer
LEFT JOIN warehouse."DimActor" actor ON actor."sourceActorId"=r."agentId" AND actor."actorType"='AI_AGENT' AND actor."isCurrent"
ON CONFLICT ("sourceRunId") DO NOTHING;
UPDATE warehouse."LoadBatch" SET "rowsInserted" = (SELECT count(*) FROM warehouse."FactAgentRun" WHERE "loadBatchId"='bootstrap-ai-v1') WHERE id='bootstrap-ai-v1';
INSERT INTO warehouse."LoadBatch" (id, "subjectArea", "sourceSystem", status, "completedAt", "rowsRead")
SELECT 'bootstrap-meta-insights-v1', 'SOCIAL_PERFORMANCE', 'Meta Graph API', 'SUCCEEDED', now(), count(*) FROM communications_meta."MetaPostInsightSnapshot"
ON CONFLICT (id) DO NOTHING;
INSERT INTO warehouse."FactMetaPostPerformance" (id, "sourceSnapshotId", "dateKey", "organizationKey", network, "postId", impressions, reach, likes, comments, shares, saves, clicks, "loadBatchId")
SELECT 'meta-insight:' || s.id, s.id, to_char(s."measuredAt"::date, 'YYYYMMDD')::integer, 'org:angisoft-technologies', coalesce(p.network, 'UNKNOWN'), s."postId",
       s.impressions, s.reach, s.likes, s.comments, s.shares, s.saves, s.clicks, 'bootstrap-meta-insights-v1'
FROM communications_meta."MetaPostInsightSnapshot" s JOIN warehouse."DimDate" d ON d."dateKey"=to_char(s."measuredAt"::date, 'YYYYMMDD')::integer
LEFT JOIN communications_meta."MetaPost" p ON p.id=s."postId"
ON CONFLICT ("sourceSnapshotId") DO NOTHING;
UPDATE warehouse."LoadBatch" SET "rowsInserted" = (SELECT count(*) FROM warehouse."FactMetaPostPerformance" WHERE "loadBatchId"='bootstrap-meta-insights-v1') WHERE id='bootstrap-meta-insights-v1';
INSERT INTO warehouse."LoadBatch" (id, "subjectArea", "sourceSystem", status, "completedAt", "rowsRead")
SELECT 'bootstrap-web-traffic-v1', 'WEB_TRAFFIC', 'AngiSoft website', 'SUCCEEDED', now(), count(*) FROM analytics."PageView"
ON CONFLICT (id) DO NOTHING;
INSERT INTO warehouse."FactWebTrafficDaily" (id, "dateKey", "organizationKey", path, "referrerHost", "viewCount", "sessionCount", "loadBatchId")
SELECT 'web:' || to_char(p."createdAt"::date, 'YYYYMMDD') || ':' || md5(p.path || coalesce(split_part(p.referrer, '/', 3), '')),
       to_char(p."createdAt"::date, 'YYYYMMDD')::integer, 'org:angisoft-technologies', p.path,
       coalesce(nullif(split_part(p.referrer, '/', 3), ''), ''), count(*), count(DISTINCT p."sessionId"), 'bootstrap-web-traffic-v1'
FROM analytics."PageView" p JOIN warehouse."DimDate" d ON d."dateKey"=to_char(p."createdAt"::date, 'YYYYMMDD')::integer
GROUP BY p."createdAt"::date, p.path, split_part(p.referrer, '/', 3)
ON CONFLICT ("dateKey", path, "referrerHost") DO NOTHING;
UPDATE warehouse."LoadBatch" SET "rowsInserted" = (SELECT count(*) FROM warehouse."FactWebTrafficDaily" WHERE "loadBatchId"='bootstrap-web-traffic-v1') WHERE id='bootstrap-web-traffic-v1';
INSERT INTO warehouse."LoadBatch" (id, "subjectArea", "sourceSystem", status, "completedAt", "rowsRead")
SELECT 'bootstrap-security-v1', 'SECURITY', 'AngiSoft audit log', 'SUCCEEDED', now(), count(*) FROM security."AuditLog"
ON CONFLICT (id) DO NOTHING;
INSERT INTO warehouse."FactSecurityDaily" (id, "dateKey", "organizationKey", "actorRole", action, entity, "eventCount", "loadBatchId")
SELECT 'security:' || to_char(a."createdAt"::date, 'YYYYMMDD') || ':' || md5(coalesce(a."actorRole", '') || a.action || a.entity),
       to_char(a."createdAt"::date, 'YYYYMMDD')::integer, 'org:angisoft-technologies', a."actorRole", a.action, a.entity, count(*), 'bootstrap-security-v1'
FROM security."AuditLog" a JOIN warehouse."DimDate" d ON d."dateKey"=to_char(a."createdAt"::date, 'YYYYMMDD')::integer
GROUP BY a."createdAt"::date, a."actorRole", a.action, a.entity
ON CONFLICT (id) DO NOTHING;
UPDATE warehouse."LoadBatch" SET "rowsInserted" = (SELECT count(*) FROM warehouse."FactSecurityDaily" WHERE "loadBatchId"='bootstrap-security-v1') WHERE id='bootstrap-security-v1';

CREATE OR REPLACE FUNCTION warehouse.populate_dim_date(p_start date, p_end date) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE inserted_count bigint;
BEGIN
  IF p_start IS NULL OR p_end IS NULL OR p_end < p_start OR p_end - p_start > 36525 THEN RAISE EXCEPTION 'Invalid DimDate range'; END IF;
  INSERT INTO warehouse."DimDate" ("dateKey", "calendarDate", year, quarter, month, "monthName", "weekOfYear", "dayOfMonth", "dayOfWeek", "dayName", "isWeekend", "isMonthEnd", "fiscalYear", "fiscalQuarter")
  SELECT to_char(d, 'YYYYMMDD')::integer, d::date, extract(year from d)::int, extract(quarter from d)::int, extract(month from d)::int,
    trim(to_char(d, 'Month')), extract(week from d)::int, extract(day from d)::int, extract(isodow from d)::int, trim(to_char(d, 'Day')),
    extract(isodow from d) IN (6,7), (d + interval '1 day')::date = date_trunc('month', d + interval '1 month')::date,
    extract(year from d)::int, extract(quarter from d)::int
  FROM generate_series(p_start, p_end, interval '1 day') AS g(d) ON CONFLICT ("calendarDate") DO NOTHING;
  GET DIAGNOSTICS inserted_count = ROW_COUNT;
  RETURN inserted_count;
END;
$$;
CREATE OR REPLACE VIEW analytics.vw_finance_daily_by_provider AS
SELECT d."calendarDate", f."providerKey", f."sourceSystem", f."currencyCode", count(*) AS transaction_count,
       sum(f."grossAmount") AS gross_amount, sum(f."feeAmount") AS fee_amount, sum(f."netAmount") AS net_amount
FROM warehouse."FactFinanceTransaction" f JOIN warehouse."DimDate" d ON d."dateKey" = f."dateKey"
GROUP BY d."calendarDate", f."providerKey", f."sourceSystem", f."currencyCode";
CREATE OR REPLACE VIEW analytics.vw_project_health_daily AS
SELECT d."calendarDate", p.status, count(*) AS project_count, count(*) FILTER (WHERE p."isAtRisk") AS at_risk_count,
       count(*) FILTER (WHERE p."isOverdue") AS overdue_count, avg(p."completionPct") AS average_completion_pct
FROM warehouse."FactProjectSnapshot" p JOIN warehouse."DimDate" d ON d."dateKey" = p."snapshotDateKey" GROUP BY d."calendarDate", p.status;
CREATE OR REPLACE VIEW analytics.vw_sales_pipeline_daily AS
SELECT d."calendarDate", s.stage, s.status, count(*) AS opportunity_count, sum(coalesce(s."expectedAmount", 0)) AS expected_amount,
       sum(coalesce(s."expectedAmount", 0) * coalesce(s."probabilityPct", 0) / 100) AS weighted_amount
FROM warehouse."FactSalesOpportunitySnapshot" s JOIN warehouse."DimDate" d ON d."dateKey" = s."snapshotDateKey" GROUP BY d."calendarDate", s.stage, s.status;
CREATE OR REPLACE VIEW analytics.vw_warehouse_load_health AS
SELECT b.id, b."subjectArea", b."sourceSystem", b.status, b."startedAt", b."completedAt", b."rowsRead", b."rowsInserted", b."rowsUpdated", b."rowsRejected", count(i.id) AS issue_count
FROM warehouse."LoadBatch" b LEFT JOIN warehouse."LoadIssue" i ON i."batchId" = b.id GROUP BY b.id;
SELECT warehouse.populate_dim_date(date '2010-01-01', date '2040-12-31');
GRANT USAGE ON SCHEMA organization, warehouse TO CURRENT_USER;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA organization, warehouse TO CURRENT_USER;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA organization, warehouse TO CURRENT_USER;
COMMIT;
