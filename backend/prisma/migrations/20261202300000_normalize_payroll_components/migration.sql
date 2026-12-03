BEGIN;

CREATE TABLE people."PayslipLineItem" (
  id text PRIMARY KEY,
  "payslipId" text NOT NULL REFERENCES people."Payslip"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  kind text NOT NULL,
  code text,
  label text NOT NULL,
  amount numeric(18,2) NOT NULL,
  statutory boolean NOT NULL DEFAULT false,
  "sortOrder" integer NOT NULL DEFAULT 0,
  "createdAt" timestamp(3) NOT NULL DEFAULT now(),
  CONSTRAINT "PayslipLineItem_kind_check" CHECK (kind IN ('EARNING','DEDUCTION')),
  CONSTRAINT "PayslipLineItem_amount_check" CHECK (amount >= 0)
);
CREATE INDEX "PayslipLineItem_payslip_kind_order_idx" ON people."PayslipLineItem" ("payslipId", kind, "sortOrder");
CREATE INDEX "PayslipLineItem_code_statutory_idx" ON people."PayslipLineItem" (code, statutory);

CREATE TABLE people."SalaryStructureComponent" (
  id text PRIMARY KEY,
  "salaryStructureId" text NOT NULL REFERENCES people."SalaryStructure"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  kind text NOT NULL,
  code text,
  label text NOT NULL,
  amount numeric(18,2) NOT NULL,
  statutory boolean NOT NULL DEFAULT false,
  taxable boolean NOT NULL DEFAULT true,
  "sortOrder" integer NOT NULL DEFAULT 0,
  "isActive" boolean NOT NULL DEFAULT true,
  "createdAt" timestamp(3) NOT NULL DEFAULT now(),
  "updatedAt" timestamp(3) NOT NULL,
  CONSTRAINT "SalaryStructureComponent_kind_check" CHECK (kind IN ('EARNING','DEDUCTION')),
  CONSTRAINT "SalaryStructureComponent_amount_check" CHECK (amount >= 0)
);
CREATE INDEX "SalaryStructureComponent_structure_kind_order_idx" ON people."SalaryStructureComponent" ("salaryStructureId", kind, "sortOrder");
CREATE INDEX "SalaryStructureComponent_code_statutory_idx" ON people."SalaryStructureComponent" (code, statutory);

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM people."SalaryStructure" s
    WHERE (s.allowances IS NOT NULL AND jsonb_typeof(s.allowances) NOT IN ('array','null'))
       OR (s.deductions IS NOT NULL AND jsonb_typeof(s.deductions) NOT IN ('array','null'))
    UNION ALL
    SELECT 1 FROM people."Payslip" p
    WHERE p.deductions IS NOT NULL AND jsonb_typeof(p.deductions) NOT IN ('array','null')
    UNION ALL
    SELECT 1 FROM people."SalaryStructure" s
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.allowances)='array' THEN s.allowances ELSE '[]'::jsonb END) x(item)
    WHERE coalesce(x.item->>'amount','') !~ '^[0-9]+(\.[0-9]+)?$' OR jsonb_typeof(x.item->'statutory') NOT IN ('boolean','null')
    UNION ALL
    SELECT 1 FROM people."SalaryStructure" s
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.deductions)='array' THEN s.deductions ELSE '[]'::jsonb END) x(item)
    WHERE coalesce(x.item->>'amount','') !~ '^[0-9]+(\.[0-9]+)?$' OR jsonb_typeof(x.item->'statutory') NOT IN ('boolean','null')
    UNION ALL
    SELECT 1 FROM people."Payslip" p
    CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(p.deductions)='array' THEN p.deductions ELSE '[]'::jsonb END) x(item)
    WHERE coalesce(x.item->>'amount','') !~ '^[0-9]+(\.[0-9]+)?$' OR jsonb_typeof(x.item->'statutory') NOT IN ('boolean','null')
  ) THEN
    RAISE EXCEPTION 'Payroll JSON contains invalid line item data; repair those records before applying migration';
  END IF;
END $$;

INSERT INTO people."SalaryStructureComponent" (id,"salaryStructureId",kind,label,amount,statutory,taxable,"sortOrder","createdAt","updatedAt")
SELECT 'salary-component:'||s.id||':earning:'||x.ordinality,s.id,'EARNING',coalesce(nullif(x.item->>'label',''),'Allowance'),
       CASE WHEN coalesce(x.item->>'amount','') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (x.item->>'amount')::numeric(18,2) ELSE 0 END,
       coalesce((x.item->>'statutory')::boolean,false),true,x.ordinality::int,s."createdAt",s."updatedAt"
FROM people."SalaryStructure" s
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.allowances)='array' THEN s.allowances ELSE '[]'::jsonb END) WITH ORDINALITY x(item,ordinality)
;

INSERT INTO people."SalaryStructureComponent" (id,"salaryStructureId",kind,label,amount,statutory,taxable,"sortOrder","createdAt","updatedAt")
SELECT 'salary-component:'||s.id||':deduction:'||x.ordinality,s.id,'DEDUCTION',coalesce(nullif(x.item->>'label',''),'Deduction'),
       CASE WHEN coalesce(x.item->>'amount','') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (x.item->>'amount')::numeric(18,2) ELSE 0 END,
       coalesce((x.item->>'statutory')::boolean,false),false,x.ordinality::int,s."createdAt",s."updatedAt"
FROM people."SalaryStructure" s
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(s.deductions)='array' THEN s.deductions ELSE '[]'::jsonb END) WITH ORDINALITY x(item,ordinality)
;

INSERT INTO people."PayslipLineItem" (id,"payslipId",kind,label,amount,statutory,"sortOrder","createdAt")
SELECT 'payslip-line:'||p.id||':'||x.ordinality,p.id,'DEDUCTION',coalesce(nullif(x.item->>'label',''),'Deduction'),
       CASE WHEN coalesce(x.item->>'amount','') ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (x.item->>'amount')::numeric(18,2) ELSE 0 END,
       coalesce((x.item->>'statutory')::boolean,false),x.ordinality::int,p."createdAt"
FROM people."Payslip" p
CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(p.deductions)='array' THEN p.deductions ELSE '[]'::jsonb END) WITH ORDINALITY x(item,ordinality)
;

ALTER TABLE people."Payslip" DROP COLUMN deductions;
ALTER TABLE people."SalaryStructure" DROP COLUMN allowances, DROP COLUMN deductions;

COMMIT;
