-- Preserve existing communication templates while establishing the normalized
-- definition/revision/variable records used by the new backend path.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

INSERT INTO "documents"."TemplateDefinition"
  ("id", "family", "code", "name", "locale", "status", "ownerId", "createdAt", "updatedAt")
SELECT
  t."id",
  CASE
    WHEN upper(coalesce(t."provider", '')) LIKE '%ZOHO%' OR upper(t."channel") = 'EMAIL' THEN 'ZOHO_EMAIL'
    WHEN upper(coalesce(t."provider", '')) LIKE '%WHATSAPP%' OR upper(t."channel") = 'WHATSAPP' THEN 'WHATSAPP'
    WHEN upper(coalesce(t."provider", '')) LIKE '%META%' OR upper(t."channel") LIKE 'META%' THEN 'META_CONTENT'
    WHEN upper(coalesce(t."provider", '')) LIKE '%TELEGRAM%' OR upper(t."channel") = 'TELEGRAM' THEN 'TELEGRAM_MESSAGE'
    ELSE 'COMMUNICATION_' || coalesce(nullif(regexp_replace(upper(t."channel"), '[^A-Z0-9_]', '_', 'g'), ''), 'OTHER')
  END,
  t."id",
  t."name",
  coalesce(nullif(t."language", ''), 'en'),
  coalesce(t."status", 'DRAFT'),
  t."createdById",
  t."createdAt",
  t."updatedAt"
FROM "communications"."CommunicationTemplate" t
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "documents"."TemplateRevision"
  ("id", "definitionId", "revision", "contentType", "body", "checksumSha256", "changeNote", "createdById", "createdAt")
SELECT
  'legacy-' || t."id",
  t."id",
  1,
  'text/html',
  t."body",
  encode(digest(convert_to(t."body", 'UTF8'), 'sha256'), 'hex'),
  'Backfilled from communications.CommunicationTemplate',
  t."createdById",
  t."createdAt"
FROM "communications"."CommunicationTemplate" t
WHERE t."body" IS NOT NULL
ON CONFLICT ("definitionId", "revision") DO NOTHING;

INSERT INTO "documents"."TemplateVariable"
  ("id", "definitionId", "key", "valueType", "required", "source", "validation", "defaultValue", "createdAt", "updatedAt")
SELECT
  'legacy-' || t."id" || '-' || v.key,
  t."id",
  v.key,
  CASE jsonb_typeof(v.value)
    WHEN 'number' THEN 'NUMBER'
    WHEN 'boolean' THEN 'BOOLEAN'
    WHEN 'array' THEN 'ARRAY'
    WHEN 'object' THEN 'JSON'
    ELSE 'STRING'
  END,
  false,
  'INPUT',
  NULL,
  CASE WHEN jsonb_typeof(v.value) = 'string' THEN v.value #>> '{}' ELSE NULL END,
  t."createdAt",
  t."updatedAt"
FROM "communications"."CommunicationTemplate" t
CROSS JOIN LATERAL jsonb_each(
  CASE WHEN jsonb_typeof(t."variables") = 'object' THEN t."variables" ELSE '{}'::jsonb END
) AS v(key, value)
ON CONFLICT ("definitionId", "key") DO NOTHING;
