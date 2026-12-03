BEGIN;
CREATE TABLE documents."ContractTerm" (
  id text PRIMARY KEY,
  "contractId" text NOT NULL REFERENCES documents."Contract"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  code text NOT NULL, label text NOT NULL, "valueType" text NOT NULL, "valueText" text,
  ordinal integer NOT NULL DEFAULT 0, "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamp(3) NOT NULL,
  CONSTRAINT "ContractTerm_type_check" CHECK ("valueType" IN ('NULL','STRING','NUMBER','BOOLEAN','OBJECT','ARRAY')),
  CONSTRAINT "ContractTerm_code_check" CHECK (length(code) BETWEEN 1 AND 160)
);
CREATE UNIQUE INDEX "ContractTerm_contract_code_key" ON documents."ContractTerm" ("contractId",code);
CREATE INDEX "ContractTerm_contract_ordinal_idx" ON documents."ContractTerm" ("contractId",ordinal);
INSERT INTO documents."ContractTerm" (id,"contractId",code,label,"valueType","valueText",ordinal,"createdAt","updatedAt")
SELECT 'ct_'||c.id||'_'||md5(kv.key), c.id, kv.key, initcap(regexp_replace(kv.key,'[_-]+',' ','g')),
 CASE jsonb_typeof(kv.value) WHEN 'null' THEN 'NULL' WHEN 'string' THEN 'STRING' WHEN 'number' THEN 'NUMBER' WHEN 'boolean' THEN 'BOOLEAN' WHEN 'array' THEN 'ARRAY' ELSE 'OBJECT' END,
 kv.value::text, row_number() OVER (PARTITION BY c.id ORDER BY kv.key)-1, coalesce(c."createdAt",CURRENT_TIMESTAMP), coalesce(c."updatedAt",CURRENT_TIMESTAMP)
FROM documents."Contract" c CROSS JOIN LATERAL jsonb_each(CASE WHEN jsonb_typeof(c.terms)='object' THEN c.terms ELSE '{}'::jsonb END) kv
ON CONFLICT ("contractId",code) DO NOTHING;
ALTER TABLE documents."Contract" DROP COLUMN terms;
ALTER TABLE documents."Contract" ADD COLUMN "templateRevisionId" text REFERENCES documents."TemplateRevision"(id) ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Contract_templateRevision_idx" ON documents."Contract" ("templateRevisionId");
ALTER TABLE crm."Invoice" ADD COLUMN "templateRevisionId" text REFERENCES documents."TemplateRevision"(id) ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Invoice_templateRevision_idx" ON crm."Invoice" ("templateRevisionId");
CREATE TABLE documents."ContractTemplate" (id text PRIMARY KEY, "definitionId" text NOT NULL UNIQUE REFERENCES documents."TemplateDefinition"(id) ON DELETE CASCADE ON UPDATE CASCADE, "contractKind" text NOT NULL, "governingLaw" text, "requiresSignature" boolean NOT NULL DEFAULT true);
CREATE INDEX "ContractTemplate_kind_idx" ON documents."ContractTemplate" ("contractKind");
CREATE TABLE documents."NdaTemplate" (id text PRIMARY KEY, "definitionId" text NOT NULL UNIQUE REFERENCES documents."TemplateDefinition"(id) ON DELETE CASCADE ON UPDATE CASCADE, "ndaKind" text NOT NULL DEFAULT 'MUTUAL', "governingLaw" text, "durationDays" integer CHECK ("durationDays" IS NULL OR "durationDays">0));
CREATE TABLE documents."InvoiceTemplate" (id text PRIMARY KEY, "definitionId" text NOT NULL UNIQUE REFERENCES documents."TemplateDefinition"(id) ON DELETE CASCADE ON UPDATE CASCADE, "defaultCurrency" char(3) NOT NULL DEFAULT 'KES', "paymentTermsDays" integer NOT NULL DEFAULT 30 CHECK ("paymentTermsDays">=0), "taxInclusive" boolean NOT NULL DEFAULT false);
CREATE TABLE documents."ReceiptTemplate" (id text PRIMARY KEY, "definitionId" text NOT NULL UNIQUE REFERENCES documents."TemplateDefinition"(id) ON DELETE CASCADE ON UPDATE CASCADE, "defaultCurrency" char(3) NOT NULL DEFAULT 'KES', "showPaymentMethod" boolean NOT NULL DEFAULT true);
CREATE TABLE documents."CompanyDocumentTemplate" (id text PRIMARY KEY, "definitionId" text NOT NULL UNIQUE REFERENCES documents."TemplateDefinition"(id) ON DELETE CASCADE ON UPDATE CASCADE, "documentType" text NOT NULL, "ownerDepartment" text);
CREATE INDEX "CompanyDocumentTemplate_type_idx" ON documents."CompanyDocumentTemplate" ("documentType");
INSERT INTO documents."ContractTemplate" (id,"definitionId","contractKind") SELECT 'ctrpl_'||id,id,coalesce(nullif(family,''),'GENERAL') FROM documents."TemplateDefinition" WHERE upper(family) LIKE '%CONTRACT%';
INSERT INTO documents."NdaTemplate" (id,"definitionId","ndaKind") SELECT 'ndatpl_'||id,id,'MUTUAL' FROM documents."TemplateDefinition" WHERE upper(family) LIKE '%NDA%';
INSERT INTO documents."InvoiceTemplate" (id,"definitionId") SELECT 'invpl_'||id,id FROM documents."TemplateDefinition" WHERE upper(family) LIKE '%INVOICE%';
INSERT INTO documents."ReceiptTemplate" (id,"definitionId") SELECT 'rectpl_'||id,id FROM documents."TemplateDefinition" WHERE upper(family) LIKE '%RECEIPT%';
INSERT INTO documents."CompanyDocumentTemplate" (id,"definitionId","documentType") SELECT 'doctpl_'||id,id,family FROM documents."TemplateDefinition" WHERE upper(family) NOT LIKE '%CONTRACT%' AND upper(family) NOT LIKE '%NDA%' AND upper(family) NOT LIKE '%INVOICE%' AND upper(family) NOT LIKE '%RECEIPT%';
COMMIT;
