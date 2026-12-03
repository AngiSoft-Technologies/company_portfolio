BEGIN;

-- Existing identity rows are real users already in the system. Give them a
-- legal-entity scope so organization reporting includes the founder/admin too;
-- this does not create employee identities or payroll records.
INSERT INTO organization."EmployeeOrgAssignment"
  (id,"employeeId","legalEntityId","departmentId","positionId","allocationPct","isPrimary","validFrom","validTo","createdAt","updatedAt")
SELECT 'employee-org-default:'||e.id,e.id,'angisoft-technologies',e."departmentId",e."positionId",100,true,e."createdAt",
  CASE WHEN e."isActive" THEN NULL ELSE greatest(e."createdAt",e."updatedAt") END,now(),now()
FROM identity."Employee" e
WHERE NOT EXISTS (
  SELECT 1 FROM organization."EmployeeOrgAssignment" a
  WHERE a."employeeId"=e.id AND a."validTo" IS NULL AND a."isPrimary"
)
ON CONFLICT DO NOTHING;

SELECT warehouse.refresh_organization_dimensions();

COMMIT;
