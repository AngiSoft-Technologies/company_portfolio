import { createHash } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../../../db';
import { newId, ts } from '../../../prisma/db';
import { requireAuth, type AuthRequest } from '../../../shared/middleware/auth';
import { requireAccess } from '../../../shared/middleware/roles';
import { logAudit } from '../../../shared/services/audit';
import { deletePrivateObject, getPrivateObjectUrl, uploadPrivateObject } from '../../files/services/storage/s3';
import { route } from '../../finance/routes/helpers';

const requestSchema = z.object({
  templateRevisionId: z.string().min(1),
  sourceDomain: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_]{1,63}$/),
  sourceId: z.string().min(1).optional(),
  variables: z.record(z.string(), z.unknown()).default({}),
});

function escapeHtml(value: unknown) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!);
}

export default function generatedDocumentsRouter(prisma: Db) {
  const router = Router();
  router.use(requireAuth);

  router.get('/:id/download', requireAccess('documents.view', ['ADMIN', 'SUPER_ADMIN', 'MANAGER']), route(async (req, res) => {
    const document = await prisma.orm.documents.GeneratedDocument.where({ id: req.params.id } as any).first().catch(() => null) as any;
    if (!document?.blobObjectId || document.renderStatus !== 'RENDERED') return res.status(404).json({ error: 'Rendered document not found' });
    const blob = await prisma.orm.storage.BlobObject.where({ id: document.blobObjectId } as any).first().catch(() => null) as any;
    if (!blob || blob.accessMode !== 'PRIVATE' || !String(blob.objectKey).startsWith('private/documents/')) return res.status(404).json({ error: 'Private document object not found' });
    const url = await getPrivateObjectUrl(String(blob.objectKey), `${String(document.family).toLowerCase()}-${document.sourceId ?? document.id}.html`);
    return res.json({ documentId: document.id, url, expiresInSeconds: 300 });
  }));

  router.post('/render', requireAccess('documents.generate', ['ADMIN', 'SUPER_ADMIN']), route(async (req: AuthRequest, res) => {
    const input = requestSchema.parse(req.body);
    const revision = await prisma.orm.documents.TemplateRevision.where({ id: input.templateRevisionId } as any).first().catch(() => null) as any;
    if (!revision) return res.status(404).json({ error: 'Template revision not found' });
    if (!String(revision.contentType).toLowerCase().startsWith('text/html')) {
      return res.status(415).json({ error: 'This renderer currently supports text/html template revisions only' });
    }
    const definition = await prisma.orm.documents.TemplateDefinition.where({ id: revision.definitionId } as any).first().catch(() => null) as any;
    const expectedFamily = input.sourceDomain;
    if (!definition || String(definition.family).toUpperCase() !== expectedFamily) {
      return res.status(400).json({ error: 'Template family does not match source record type' });
    }
    const sourceId = input.sourceId ?? null;
    if (['INVOICE', 'CONTRACT', 'NDA', 'RECEIPT'].includes(input.sourceDomain) && !input.sourceId) {
      return res.status(400).json({ error: 'sourceId is required for business-record documents' });
    }
    let source: any;
    if (input.sourceDomain === 'INVOICE' && sourceId) source = await prisma.orm.crm.Invoice.where({ id: sourceId } as any).first().catch(() => null);
    else if (input.sourceDomain === 'CONTRACT' || input.sourceDomain === 'NDA') {
      if (sourceId) source = await prisma.orm.documents.Contract.where({ id: sourceId } as any).first().catch(() => null);
    } else if (input.sourceDomain === 'RECEIPT') {
      if (sourceId) source = await prisma.orm.finance.FinanceTransaction.where({ id: sourceId } as any).first().catch(() => null);
    }
    if (['INVOICE', 'CONTRACT', 'NDA', 'RECEIPT'].includes(input.sourceDomain) && !source) {
      return res.status(404).json({ error: `${input.sourceDomain} source record not found` });
    }
    const variables = await prisma.orm.documents.TemplateVariable.where({ definitionId: definition.id } as any).all() as any[];
    const values: Record<string, unknown> = {
      ...input.variables,
      ...Object.fromEntries(Object.entries(source ?? {}).map(([key, value]) => [`record.${key}`, value])),
    };
    const missing = variables.filter((variable) => variable.required && values[variable.key] == null && !variable.defaultValue).map((variable) => variable.key);
    if (missing.length) return res.status(400).json({ error: 'Required template variables are missing', missing });
    const html = String(revision.body).replace(/\{\{\s*([A-Za-z][A-Za-z0-9_.-]{0,119})\s*\}\}/g, (_match, key: string) => {
      const variable = variables.find((row) => row.key === key);
      const value = values[key] ?? variable?.defaultValue ?? '';
      return variable?.valueType === 'JSON' ? escapeHtml(JSON.stringify(value)) : escapeHtml(value);
    });
    const bytes = Buffer.from(html, 'utf8');
    const checksumSha256 = createHash('sha256').update(bytes).digest('hex');
    const now = ts();
    const documentId = newId();
    const blobId = newId();
    const objectKey = `private/documents/${input.sourceDomain.toLowerCase()}/${documentId}.html`;
    const stored = await uploadPrivateObject({ key: objectKey, body: bytes, contentType: 'text/html; charset=utf-8' });
    let generated: any;
    let blob: any;
    try {
      const result = await prisma.transaction(async (tx) => {
        const blobRecord = await tx.orm.storage.BlobObject.create({
          id: blobId, storageProvider: 'S3', bucket: stored.bucket, objectKey: stored.key,
          objectVersion: null, classification: 'CONFIDENTIAL', accessMode: 'PRIVATE',
          mimeType: 'text/html; charset=utf-8', byteSize: BigInt(bytes.byteLength), checksumSha256,
          encryptionKeyRef: 'S3_SERVER_SIDE_AES256', ownerDomain: 'DOCUMENT', ownerId: documentId,
          uploadedById: req.user?.sub ?? null, createdAt: now, verifiedAt: now, retentionUntil: null, legalHold: false,
        } as any);
        const generatedRecord = await tx.orm.documents.GeneratedDocument.create({
          id: documentId, family: input.sourceDomain, templateRevisionId: revision.id,
          sourceDomain: input.sourceDomain, sourceId, blobObjectId: blobRecord.id,
          renderStatus: 'RENDERED', checksumSha256, mimeType: 'text/html; charset=utf-8',
          error: null, requestedById: req.user?.sub ?? null, requestedAt: now, renderedAt: now,
        } as any);
        return { generated: generatedRecord, blob: blobRecord };
      });
      generated = result.generated;
      blob = result.blob;
    } catch (error) {
      await deletePrivateObject(objectKey).catch(() => undefined);
      throw error;
    }
    await logAudit({ actorId: req.user?.sub, actorRole: req.user?.role as any, action: 'documents.render', entity: 'GeneratedDocument', entityId: generated.id, meta: { family: generated.family, sourceDomain: generated.sourceDomain, sourceId: generated.sourceId, checksumSha256 } });
    const downloadUrl = await getPrivateObjectUrl(objectKey, `${input.sourceDomain.toLowerCase()}-${sourceId ?? documentId}.html`);
    return res.status(201).json({ document: generated, blob: { id: blob.id, mimeType: blob.mimeType, byteSize: String(blob.byteSize), checksumSha256: blob.checksumSha256 }, downloadUrl });
  }));

  return router;
}
