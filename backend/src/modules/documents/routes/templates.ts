import { Router } from 'express';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Db, Tx } from '../../../db';
import { newId, ts } from '../../../prisma/db';
import { requireAuth, type AuthRequest } from '../../../shared/middleware/auth';
import { requireAccess } from '../../../shared/middleware/roles';
import { logAudit } from '../../../shared/services/audit';
import { route } from '../../finance/routes/helpers';
import { deletePrivateObject, getPrivateObjectUrl, uploadPrivateObject } from '../../files/services/storage/s3';

const familySchema = z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_]{1,63}$/);
const bodySchema = z.object({
  family: familySchema,
  code: z.string().min(1).max(120),
  name: z.string().min(1).max(240),
  locale: z.string().min(2).max(16).default('en'),
  contentType: z.string().min(1).default('text/html'),
  body: z.string().min(1),
  changeNote: z.string().max(500).optional(),
  variables: z.array(z.object({
    key: z.string().regex(/^[A-Za-z][A-Za-z0-9_.-]{0,119}$/),
    valueType: z.enum(['STRING', 'NUMBER', 'BOOLEAN', 'DATE', 'MONEY', 'JSON']),
    required: z.boolean().default(false),
    source: z.string().min(1).default('INPUT'),
    validation: z.string().optional().nullable(),
    defaultValue: z.string().optional().nullable(),
  })).default([]),
});

const packageTemplateSchema = z.object({
  type: z.literal('template'),
  family: familySchema,
  code: z.string().min(1).max(120),
  name: z.string().min(1).max(240),
  locale: z.string().min(2).max(16).default('en'),
  revision: z.number().int().positive(),
  contentType: z.string().min(1),
  body: z.string().min(1),
  checksumSha256: z.string().regex(/^[a-f0-9]{64}$/),
  changeNote: z.string().nullable().optional(),
  variables: bodySchema.shape.variables,
});

const packageHeaderSchema = z.object({
  type: z.literal('angisoft-template-package'),
  formatVersion: z.literal(1),
  createdAt: z.string().datetime(),
  recordCount: z.number().int().nonnegative(),
});

async function ensureFamilyMetadata(tx: Tx, definition: any) {
  const family = String(definition.family).toUpperCase();
  if (family.includes('CONTRACT')) {
    const exists = await tx.orm.documents.ContractTemplate.where({ definitionId: definition.id } as any).first();
    if (!exists) await tx.orm.documents.ContractTemplate.create({ id: `ctrpl_${definition.id}`, definitionId: definition.id, contractKind: family, governingLaw: null, requiresSignature: true } as any);
  } else if (family.includes('NDA')) {
    const exists = await tx.orm.documents.NdaTemplate.where({ definitionId: definition.id } as any).first();
    if (!exists) await tx.orm.documents.NdaTemplate.create({ id: `ndatpl_${definition.id}`, definitionId: definition.id, ndaKind: 'MUTUAL', governingLaw: null, durationDays: null } as any);
  } else if (family.includes('INVOICE')) {
    const exists = await tx.orm.documents.InvoiceTemplate.where({ definitionId: definition.id } as any).first();
    if (!exists) await tx.orm.documents.InvoiceTemplate.create({ id: `invpl_${definition.id}`, definitionId: definition.id, defaultCurrency: 'KES', paymentTermsDays: 30, taxInclusive: false } as any);
  } else if (family.includes('RECEIPT')) {
    const exists = await tx.orm.documents.ReceiptTemplate.where({ definitionId: definition.id } as any).first();
    if (!exists) await tx.orm.documents.ReceiptTemplate.create({ id: `rectpl_${definition.id}`, definitionId: definition.id, defaultCurrency: 'KES', showPaymentMethod: true } as any);
  } else {
    const exists = await tx.orm.documents.CompanyDocumentTemplate.where({ definitionId: definition.id } as any).first();
    if (!exists) await tx.orm.documents.CompanyDocumentTemplate.create({ id: `doctpl_${definition.id}`, definitionId: definition.id, documentType: family, ownerDepartment: null } as any);
  }
}

export default function documentTemplatesRouter(prisma: Db) {
  const router = Router();
  router.use(requireAuth);

  router.get('/packages/export', requireAccess('documents.templates.manage', ['ADMIN', 'SUPER_ADMIN']), route(async (req: AuthRequest, res) => {
    const requestedFamily = typeof req.query.family === 'string' ? String(req.query.family).toUpperCase() : null;
    if (requestedFamily && !familySchema.safeParse(requestedFamily).success) {
      return res.status(400).json({ error: 'family must be an uppercase document family code' });
    }
    const definitions = await prisma.orm.documents.TemplateDefinition
      .where(requestedFamily ? ({ family: requestedFamily } as any) : ({} as any))
      .orderBy((row: any) => row.updatedAt.asc()).limit(500).all() as any[];
    const definitionIds = new Set(definitions.map((item) => String(item.id)));
    const [revisions, variables] = await Promise.all([
      prisma.orm.documents.TemplateRevision.limit(5000).all() as any,
      prisma.orm.documents.TemplateVariable.limit(10000).all() as any,
    ]);
    const records: string[] = [];
    for (const definition of definitions) {
      const versions = revisions.filter((item: any) => item.definitionId === definition.id)
        .sort((a: any, b: any) => Number(a.revision) - Number(b.revision));
      for (const revision of versions) {
        records.push(JSON.stringify({
          type: 'template', family: definition.family, code: definition.code,
          name: definition.name, locale: definition.locale, revision: revision.revision,
          contentType: revision.contentType, body: revision.body,
          checksumSha256: revision.checksumSha256, changeNote: revision.changeNote,
          variables: variables.filter((item: any) => item.definitionId === definition.id)
            .map((item: any) => ({
              key: item.key, valueType: item.valueType, required: item.required,
              source: item.source, validation: item.validation, defaultValue: item.defaultValue,
            })),
        }));
      }
    }
    if (records.length > 1000) return res.status(413).json({ error: 'Export exceeds the 1,000 revision package limit; export a single family or split the package' });
    if (revisions.some((item: any) => definitionIds.has(String(item.definitionId)) && createHash('sha256').update(String(item.body)).digest('hex') !== item.checksumSha256)) {
      return res.status(409).json({ error: 'A stored template revision checksum is invalid; export stopped' });
    }
    const contents = [JSON.stringify({
      type: 'angisoft-template-package', formatVersion: 1,
      createdAt: new Date().toISOString(), recordCount: records.length,
    }), ...records].join('\n') + '\n';
    const bytes = Buffer.from(contents, 'utf8');
    const checksumSha256 = createHash('sha256').update(bytes).digest('hex');
    const transferId = newId();
    const objectKey = `private/template-packages/export/${transferId}.jsonl`;
    const stored = await uploadPrivateObject({ key: objectKey, body: bytes, contentType: 'application/x-ndjson' });
    const now = ts();
    const blobId = newId();
    await prisma.transaction(async (tx) => {
      const blob = await tx.orm.storage.BlobObject.create({
        id: blobId, storageProvider: 'S3', bucket: stored.bucket, objectKey: stored.key,
        objectVersion: null, classification: 'CONFIDENTIAL', accessMode: 'PRIVATE',
        mimeType: 'application/x-ndjson', byteSize: BigInt(bytes.byteLength), checksumSha256,
        encryptionKeyRef: 'S3_SERVER_SIDE_AES256', ownerDomain: 'TEMPLATE_PACKAGE', ownerId: transferId,
        uploadedById: req.user?.sub ?? null, createdAt: now, verifiedAt: now, retentionUntil: null, legalHold: false,
      } as any);
      await tx.orm.documents.TemplatePackageTransfer.create({
        id: transferId, direction: 'EXPORT', formatVersion: 1,
        family: requestedFamily, checksumSha256, blobObjectId: blob.id,
        status: 'SUCCEEDED', error: null, requestedById: req.user?.sub ?? null,
        createdAt: now, completedAt: now,
      } as any);
    });
    const downloadUrl = await getPrivateObjectUrl(objectKey, `angisoft-template-package-${transferId}.jsonl`);
    await logAudit({ actorId: req.user?.sub, actorRole: req.user?.role as any, action: 'documents.template_package.export', entity: 'TemplatePackageTransfer', entityId: transferId, meta: { formatVersion: 1, recordCount: records.length, checksumSha256 } });
    return res.json({ transferId, formatVersion: 1, recordCount: records.length, checksumSha256, downloadUrl, expiresInSeconds: 300 });
  }));

  router.post('/packages/import', requireAccess('documents.templates.manage', ['ADMIN', 'SUPER_ADMIN']), route(async (req: AuthRequest, res) => {
    const jsonl = typeof req.body?.jsonl === 'string' ? req.body.jsonl : '';
    if (!jsonl || Buffer.byteLength(jsonl, 'utf8') > 5 * 1024 * 1024) {
      return res.status(400).json({ error: 'jsonl must be provided and be no larger than 5 MiB' });
    }
    const lines = jsonl.split(/\r?\n/).filter((line: string) => line.trim().length > 0);
    if (lines.length < 1) return res.status(400).json({ error: 'Template package is empty' });
    let header: unknown;
    let packageRecords: unknown[];
    try {
      header = JSON.parse(lines[0]);
      packageRecords = lines.slice(1).map((line: string) => JSON.parse(line));
    } catch {
      return res.status(400).json({ error: 'Template package contains invalid JSONL' });
    }
    const parsedHeader = packageHeaderSchema.safeParse(header);
    const parsedRecords = z.array(packageTemplateSchema).max(1000).safeParse(packageRecords);
    if (!parsedHeader.success || !parsedRecords.success || parsedHeader.data.recordCount !== parsedRecords.data.length) {
      return res.status(400).json({ error: 'Template package header, schema, or record count is invalid' });
    }
    const records = parsedRecords.data;
    const identities = records.map((item) => `${item.family}\0${item.code}\0${item.locale}\0${item.revision}`);
    if (new Set(identities).size !== identities.length) {
      return res.status(400).json({ error: 'Template package contains duplicate family/code/locale/revision rows' });
    }
    for (const item of records) {
      if (createHash('sha256').update(item.body).digest('hex') !== item.checksumSha256) {
        return res.status(400).json({ error: `Template body checksum does not match ${item.family}/${item.code}/${item.revision}` });
      }
    }
    const checksumSha256 = createHash('sha256').update(jsonl, 'utf8').digest('hex');
    if (typeof req.body?.checksumSha256 === 'string' && req.body.checksumSha256 !== checksumSha256) {
      return res.status(400).json({ error: 'Template package checksum does not match its JSONL content' });
    }
    const transferId = newId();
    const blobId = newId();
    const objectKey = `private/template-packages/import/${transferId}.jsonl`;
    const bytes = Buffer.from(jsonl, 'utf8');
    const stored = await uploadPrivateObject({ key: objectKey, body: bytes, contentType: 'application/x-ndjson' });
    const now = ts();
    let imported = 0;
    try {
      await prisma.transaction(async (tx) => {
        const blob = await tx.orm.storage.BlobObject.create({
          id: blobId, storageProvider: 'S3', bucket: stored.bucket, objectKey: stored.key,
          objectVersion: null, classification: 'CONFIDENTIAL', accessMode: 'PRIVATE',
          mimeType: 'application/x-ndjson', byteSize: BigInt(bytes.byteLength), checksumSha256,
          encryptionKeyRef: 'S3_SERVER_SIDE_AES256', ownerDomain: 'TEMPLATE_PACKAGE', ownerId: transferId,
          uploadedById: req.user?.sub ?? null, createdAt: now, verifiedAt: now, retentionUntil: null, legalHold: false,
        } as any);
        for (const item of records) {
          let definition = await tx.orm.documents.TemplateDefinition
            .where({ family: item.family, code: item.code, locale: item.locale } as any).first() as any;
          if (!definition) {
            definition = await tx.orm.documents.TemplateDefinition.create({
              id: newId(), family: item.family, code: item.code, name: item.name, locale: item.locale,
              status: 'DRAFT', ownerId: req.user?.sub ?? null, createdAt: now, updatedAt: now,
            } as any);
          }
          await ensureFamilyMetadata(tx, definition);
          const existing = await tx.orm.documents.TemplateRevision.where({ definitionId: definition.id } as any).all() as any[];
          const existingRevision = existing.find((revision) => Number(revision.revision) === item.revision);
          if (existingRevision) {
            if (existingRevision.checksumSha256 !== item.checksumSha256) {
              throw new Error(`Revision checksum conflict for ${item.family}/${item.code}/${item.revision}`);
            }
            continue;
          }
          await tx.orm.documents.TemplateRevision.create({
            id: newId(), definitionId: definition.id, revision: item.revision,
            contentType: item.contentType, body: item.body, checksumSha256: item.checksumSha256,
            changeNote: item.changeNote ?? 'Imported from JSONL package', createdById: req.user?.sub ?? null, createdAt: now,
          } as any);
          for (const variable of item.variables) {
            const prior = await tx.orm.documents.TemplateVariable
              .where({ definitionId: definition.id, key: variable.key } as any).first() as any;
            const values = {
              valueType: variable.valueType, required: variable.required, source: variable.source,
              validation: variable.validation ?? null, defaultValue: variable.defaultValue ?? null, updatedAt: now,
            };
            if (prior) await tx.orm.documents.TemplateVariable.where({ id: prior.id }).update(values as any);
            else await tx.orm.documents.TemplateVariable.create({
              id: newId(), definitionId: definition.id, key: variable.key, ...values, createdAt: now,
            } as any);
          }
          imported += 1;
        }
        await tx.orm.documents.TemplatePackageTransfer.create({
          id: transferId, direction: 'IMPORT', formatVersion: 1, family: null,
          checksumSha256, blobObjectId: blob.id, status: 'SUCCEEDED', error: null,
          requestedById: req.user?.sub ?? null, createdAt: now, completedAt: now,
        } as any);
      });
    } catch (error) {
      await deletePrivateObject(objectKey).catch(() => undefined);
      throw error;
    }
    await logAudit({ actorId: req.user?.sub, actorRole: req.user?.role as any, action: 'documents.template_package.import', entity: 'TemplatePackageTransfer', entityId: transferId, meta: { formatVersion: 1, recordCount: records.length, imported, checksumSha256 } });
    return res.status(201).json({ transferId, formatVersion: 1, recordCount: records.length, imported, checksumSha256 });
  }));

  router.get('/', requireAccess('documents.templates.view', ['ADMIN', 'SUPER_ADMIN', 'MANAGER']), route(async (req, res) => {
    const family = req.query.family ? String(req.query.family).toUpperCase() : null;
    if (family && !familySchema.safeParse(family).success) return res.status(400).json({ error: 'family must be an uppercase document family code' });
    const definitions = await prisma.orm.documents.TemplateDefinition
      .where(family ? ({ family } as any) : ({} as any)).orderBy((row: any) => row.updatedAt.desc()).limit(500).all();
    const definitionIds = new Set(definitions.map((row: any) => String(row.id)));
    const [revisions, variables] = await Promise.all([
      prisma.orm.documents.TemplateRevision.limit(2000).all(),
      prisma.orm.documents.TemplateVariable.limit(3000).all(),
    ]);
    return res.json({
      templates: definitions.map((definition: any) => ({
        ...definition,
        revisions: revisions.filter((revision: any) => definitionIds.has(String(revision.definitionId)) && revision.definitionId === definition.id)
          .sort((a: any, b: any) => Number(b.revision) - Number(a.revision)),
        variables: variables.filter((variable: any) => variable.definitionId === definition.id),
      })),
    });
  }));

  router.post('/', requireAccess('documents.templates.manage', ['ADMIN', 'SUPER_ADMIN']), route(async (req: AuthRequest, res) => {
    const input = bodySchema.parse(req.body);
    const duplicate = await prisma.orm.documents.TemplateDefinition.where({ family: input.family, code: input.code, locale: input.locale } as any).first().catch(() => null);
    if (duplicate) return res.status(409).json({ error: 'A template with this family, code, and locale already exists' });
    const now = ts();
    const { definition, revision } = await prisma.transaction(async (tx) => {
      const createdDefinition = await tx.orm.documents.TemplateDefinition.create({
        id: newId(), family: input.family, code: input.code, name: input.name, locale: input.locale,
        status: 'DRAFT', ownerId: req.user?.sub ?? null, createdAt: now, updatedAt: now,
      } as any);
      await ensureFamilyMetadata(tx, createdDefinition);
      const createdRevision = await tx.orm.documents.TemplateRevision.create({
        id: newId(), definitionId: createdDefinition.id, revision: 1, contentType: input.contentType,
        body: input.body, checksumSha256: createHash('sha256').update(input.body).digest('hex'),
        changeNote: input.changeNote ?? 'Initial revision', createdById: req.user?.sub ?? null, createdAt: now,
      } as any);
      for (const variable of input.variables) {
        await tx.orm.documents.TemplateVariable.create({ id: newId(), definitionId: createdDefinition.id, ...variable, validation: variable.validation ?? null, defaultValue: variable.defaultValue ?? null, createdAt: now, updatedAt: now } as any);
      }
      return { definition: createdDefinition, revision: createdRevision };
    });
    await logAudit({ actorId: req.user?.sub, actorRole: req.user?.role as any, action: 'documents.template.create', entity: 'TemplateDefinition', entityId: definition.id, meta: { family: input.family, revision: 1 } });
    return res.status(201).json({ template: definition, revision });
  }));

  router.post('/:id/revisions', requireAccess('documents.templates.manage', ['ADMIN', 'SUPER_ADMIN']), route(async (req: AuthRequest, res) => {
    const input = bodySchema.pick({ body: true, contentType: true, changeNote: true }).extend({
      variables: bodySchema.shape.variables,
    }).parse(req.body);
    const definition = await prisma.orm.documents.TemplateDefinition.where({ id: req.params.id } as any).first().catch(() => null) as any;
    if (!definition) return res.status(404).json({ error: 'Document template not found' });
    const current = await prisma.orm.documents.TemplateRevision.where({ definitionId: definition.id } as any).all() as any[];
    const revisionNumber = current.reduce((max, revision) => Math.max(max, Number(revision.revision) || 0), 0) + 1;
    const now = ts();
    const revision = await prisma.orm.documents.TemplateRevision.create({
      id: newId(), definitionId: definition.id, revision: revisionNumber, contentType: input.contentType,
      body: input.body, checksumSha256: createHash('sha256').update(input.body).digest('hex'),
      changeNote: input.changeNote ?? null, createdById: req.user?.sub ?? null, createdAt: now,
    } as any);
    for (const variable of input.variables) {
      const existing = await prisma.orm.documents.TemplateVariable.where({ definitionId: definition.id, key: variable.key } as any).first().catch(() => null) as any;
      const values = { valueType: variable.valueType, required: variable.required, source: variable.source, validation: variable.validation ?? null, defaultValue: variable.defaultValue ?? null, updatedAt: now };
      if (existing) await prisma.orm.documents.TemplateVariable.where({ id: existing.id }).update(values as any);
      else await prisma.orm.documents.TemplateVariable.create({ id: newId(), definitionId: definition.id, key: variable.key, ...values, createdAt: now } as any);
    }
    await prisma.orm.documents.TemplateDefinition.where({ id: definition.id }).update({ name: req.body?.name ?? definition.name, updatedAt: now } as any);
    await logAudit({ actorId: req.user?.sub, actorRole: req.user?.role as any, action: 'documents.template.revise', entity: 'TemplateDefinition', entityId: definition.id, meta: { revision: revisionNumber } });
    return res.status(201).json({ templateId: definition.id, revision });
  }));

  return router;
}
