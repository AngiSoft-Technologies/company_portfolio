BEGIN;

CREATE INDEX IF NOT EXISTS "EmployeeOrgAssignment_current_actor_scope_idx"
  ON organization."EmployeeOrgAssignment" ("employeeId","validFrom" DESC)
  INCLUDE ("legalEntityId","businessUnitId","departmentId","officeId","isPrimary")
  WHERE "validTo" IS NULL;
CREATE INDEX IF NOT EXISTS "AgentOrgAssignment_current_actor_scope_idx"
  ON organization."AgentOrgAssignment" ("agentId","validFrom" DESC)
  INCLUDE ("legalEntityId","businessUnitId","departmentId","officeId")
  WHERE active AND "validTo" IS NULL;

CREATE OR REPLACE FUNCTION warehouse.organization_key(
  p_legal_entity_id text,
  p_business_unit_id text DEFAULT NULL,
  p_department_id text DEFAULT NULL,
  p_office_id text DEFAULT NULL,
  p_valid_from timestamp DEFAULT NULL
) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_business_unit_id IS NULL AND p_department_id IS NULL AND p_office_id IS NULL
      THEN 'org:' || p_legal_entity_id
    ELSE 'org:' || p_legal_entity_id || '|' || coalesce(p_business_unit_id,'-') || '|' ||
         coalesce(p_department_id,'-') || '|' || coalesce(p_office_id,'-') || '|from=' ||
         coalesce(to_char(p_valid_from,'YYYYMMDDHH24MISSMS'),'unknown')
  END
$$;

-- AI agents are first-class workforce actors. Assign only existing Agent rows
-- to the company; no synthetic human employees or payroll records are created.
INSERT INTO organization."AgentOrgAssignment"
  (id,"agentId","legalEntityId","authorityLevel",active,"validFrom","createdAt","updatedAt")
SELECT 'agent-org-default:'||a.id,a.id,'angisoft-technologies','APPROVAL_REQUIRED',true,
       a."createdAt",now(),now()
FROM system."Agent" a
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION warehouse.refresh_organization_dimensions()
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE
  v_count bigint;
BEGIN
  WITH scopes AS (
    SELECT e.id legal_entity_id,NULL::text business_unit_id,NULL::text department_id,NULL::text office_id,
           e."displayName" legal_entity_name,NULL::text business_unit_name,NULL::text department_name,NULL::text office_name,
           e."countryCode" country_code,e."createdAt" valid_from,NULL::timestamp valid_to,true is_current
    FROM organization."LegalEntity" e
    UNION
    SELECT e.id,bu.id,NULL::text,NULL::text,e."displayName",bu.name,NULL::text,NULL::text,e."countryCode",bu."validFrom",bu."validTo",bu."validTo" IS NULL
    FROM organization."BusinessUnit" bu JOIN organization."LegalEntity" e ON e.id=bu."legalEntityId"
    UNION
    SELECT e.id,bu.id,NULL::text,o.id,e."displayName",bu.name,NULL::text,o.name,e."countryCode",bo."validFrom",bo."validTo",bo."validTo" IS NULL
    FROM organization."BusinessUnitOffice" bo JOIN organization."BusinessUnit" bu ON bu.id=bo."businessUnitId"
      JOIN organization."LegalEntity" e ON e.id=bu."legalEntityId" JOIN people."Office" o ON o.id=bo."officeId"
    UNION
    SELECT a."legalEntityId",a."businessUnitId",a."departmentId",a."officeId",e."displayName",bu.name,d.name,o.name,e."countryCode",a."validFrom",a."validTo",a."validTo" IS NULL
    FROM organization."EmployeeOrgAssignment" a JOIN organization."LegalEntity" e ON e.id=a."legalEntityId"
      LEFT JOIN organization."BusinessUnit" bu ON bu.id=a."businessUnitId"
      LEFT JOIN people."Department" d ON d.id=a."departmentId"
      LEFT JOIN people."Office" o ON o.id=a."officeId"
    UNION
    SELECT a."legalEntityId",a."businessUnitId",a."departmentId",a."officeId",e."displayName",bu.name,d.name,o.name,e."countryCode",a."validFrom",a."validTo",a.active AND a."validTo" IS NULL
    FROM organization."AgentOrgAssignment" a JOIN organization."LegalEntity" e ON e.id=a."legalEntityId"
      LEFT JOIN organization."BusinessUnit" bu ON bu.id=a."businessUnitId"
      LEFT JOIN people."Department" d ON d.id=a."departmentId"
      LEFT JOIN people."Office" o ON o.id=a."officeId"
  ), keyed AS (
    SELECT warehouse.organization_key(legal_entity_id,business_unit_id,department_id,office_id,valid_from) organization_key,
           scopes.*,
           row_number() OVER (
             PARTITION BY warehouse.organization_key(legal_entity_id,business_unit_id,department_id,office_id,valid_from)
             ORDER BY is_current DESC,valid_from ASC
           ) AS key_rank
    FROM scopes
  )
  INSERT INTO warehouse."DimOrganization"
    ("organizationKey","legalEntityId","businessUnitId","departmentId","officeId","legalEntityName","businessUnitName","departmentName","officeName","countryCode","validFrom","validTo","isCurrent")
  SELECT organization_key,legal_entity_id,business_unit_id,department_id,office_id,
         legal_entity_name,business_unit_name,department_name,office_name,country_code,valid_from,valid_to,is_current
  FROM keyed WHERE key_rank=1
  ON CONFLICT ("organizationKey") DO UPDATE SET "legalEntityName"=excluded."legalEntityName","businessUnitName"=excluded."businessUnitName",
    "departmentName"=excluded."departmentName","officeName"=excluded."officeName","countryCode"=excluded."countryCode",
    "validFrom"=least(warehouse."DimOrganization"."validFrom",excluded."validFrom"),"validTo"=excluded."validTo","isCurrent"=excluded."isCurrent";
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

ALTER FUNCTION warehouse.refresh_enterprise(date) RENAME TO refresh_enterprise_core;
CREATE OR REPLACE FUNCTION warehouse.refresh_enterprise(p_as_of date DEFAULT current_date)
RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE
  v_result jsonb;
BEGIN
  PERFORM warehouse.refresh_organization_dimensions();
  -- Rewind today's workforce grain to the loader's stable company key before
  -- its upsert. The scoped assignment key is restored after facts are loaded.
  UPDATE warehouse."FactWorkforceDaily" f
  SET "organizationKey"=warehouse.organization_key('angisoft-technologies')
  WHERE f."dateKey"=to_char(p_as_of,'YYYYMMDD')::int;
  v_result := warehouse.refresh_enterprise_core(p_as_of);
  IF v_result->>'status' <> 'succeeded' THEN RETURN v_result; END IF;

  UPDATE warehouse."FactSalesOpportunitySnapshot" f SET "organizationKey"=warehouse.organization_key(a."legalEntityId",a."businessUnitId",a."departmentId",a."officeId",a."validFrom")
  FROM crm."Opportunity" o JOIN LATERAL (
    SELECT x.* FROM organization."EmployeeOrgAssignment" x WHERE x."employeeId"=o."assignedToId"
      AND x."validFrom"::date<=p_as_of AND (x."validTo" IS NULL OR x."validTo"::date>p_as_of)
    ORDER BY x."isPrimary" DESC,x."validFrom" DESC LIMIT 1
  ) a ON true
  WHERE f."sourceOpportunityId"=o.id AND f."snapshotDateKey"=to_char(p_as_of,'YYYYMMDD')::int;

  UPDATE warehouse."FactLeadSnapshot" f SET "organizationKey"=warehouse.organization_key(a."legalEntityId",a."businessUnitId",a."departmentId",a."officeId",a."validFrom")
  FROM crm."Lead" l JOIN LATERAL (
    SELECT x.* FROM organization."EmployeeOrgAssignment" x WHERE x."employeeId"=l."assignedToId"
      AND x."validFrom"::date<=p_as_of AND (x."validTo" IS NULL OR x."validTo"::date>p_as_of)
    ORDER BY x."isPrimary" DESC,x."validFrom" DESC LIMIT 1
  ) a ON true
  WHERE f."sourceLeadId"=l.id AND f."snapshotDateKey"=to_char(p_as_of,'YYYYMMDD')::int;

  UPDATE warehouse."FactProjectSnapshot" f SET "organizationKey"=warehouse.organization_key(a."legalEntityId",a."businessUnitId",a."departmentId",a."officeId",a."validFrom")
  FROM projects."ClientProject" p JOIN LATERAL (
    SELECT x.* FROM organization."EmployeeOrgAssignment" x WHERE x."employeeId"=p."ownerId"
      AND x."validFrom"::date<=p_as_of AND (x."validTo" IS NULL OR x."validTo"::date>p_as_of)
    ORDER BY x."isPrimary" DESC,x."validFrom" DESC LIMIT 1
  ) a ON true
  WHERE f."sourceProjectId"=p.id AND f."snapshotDateKey"=to_char(p_as_of,'YYYYMMDD')::int;

  WITH current_assignment AS (
    SELECT DISTINCT ON (a."employeeId") a.*
    FROM organization."EmployeeOrgAssignment" a
    WHERE a."validFrom"::date<=p_as_of AND (a."validTo" IS NULL OR a."validTo"::date>p_as_of)
    ORDER BY a."employeeId",a."isPrimary" DESC,a."validFrom" DESC
  )
  UPDATE warehouse."FactWorkforceDaily" f SET "organizationKey"=warehouse.organization_key(a."legalEntityId",a."businessUnitId",a."departmentId",a."officeId",a."validFrom")
  FROM current_assignment a
  WHERE f."actorKey"='employee:'||a."employeeId" AND f."dateKey"=to_char(p_as_of,'YYYYMMDD')::int;

  WITH current_assignment AS (
    SELECT DISTINCT ON (a."agentId") a.*
    FROM organization."AgentOrgAssignment" a
    WHERE a.active AND a."validFrom"::date<=p_as_of AND (a."validTo" IS NULL OR a."validTo"::date>p_as_of)
    ORDER BY a."agentId",a."validFrom" DESC
  )
  UPDATE warehouse."FactWorkforceDaily" f SET "organizationKey"=warehouse.organization_key(a."legalEntityId",a."businessUnitId",a."departmentId",a."officeId",a."validFrom")
  FROM current_assignment a
  WHERE f."actorKey"='agent:'||a."agentId" AND f."dateKey"=to_char(p_as_of,'YYYYMMDD')::int;

  UPDATE warehouse."FactAgentRun" f SET "organizationKey"=warehouse.organization_key(a."legalEntityId",a."businessUnitId",a."departmentId",a."officeId",a."validFrom")
  FROM system."AgentRun" r JOIN LATERAL (
    SELECT x.* FROM organization."AgentOrgAssignment" x WHERE x."agentId"=r."agentId" AND x.active
      AND x."validFrom"<=r."startedAt" AND (x."validTo" IS NULL OR x."validTo">r."startedAt")
    ORDER BY x."validFrom" DESC LIMIT 1
  ) a ON true
  WHERE f."sourceRunId"=r.id;

  RETURN v_result || jsonb_build_object('organizationScopesRefreshed',true);
END;
$$;

COMMIT;
