import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../../../db';
import { newId, ts } from '../../../prisma/db';
import { requireAuth, AuthRequest } from '../../../shared/middleware/auth';
import { requireAccess } from '../../../shared/middleware/roles';
import { logAudit } from '../../../shared/services/audit';
import { getProviderCapabilities, ProviderCapabilityError } from '../services/capabilities';

const templateStatus = z.enum(['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'ARCHIVED']);

const templateSchema = z.object({
  channel: z.string().min(1),
  provider: z.string().optional().nullable(),
  name: z.string().min(1),
  language: z.string().optional().nullable(),
  status: templateStatus.optional(),
  externalId: z.string().optional().nullable(),
  body: z.string().optional().nullable(),
  variables: z.any().optional(),
  metadata: z.any().optional(),
});

const patchSchema = templateSchema.partial().refine((value) => Object.keys(value).length > 0, { message: 'No fields to update' });

function templateFamily(template: { channel: string; provider?: string | null }): string {
  const provider = String(template.provider || '').toUpperCase();
  const channel = String(template.channel || '').toUpperCase();
  if (provider.includes('ZOHO') || channel === 'EMAIL') return 'ZOHO_EMAIL';
  if (provider.includes('WHATSAPP') || channel === 'WHATSAPP') return 'WHATSAPP';
  if (provider.includes('INSTAGRAM') || provider.includes('FACEBOOK') || channel.startsWith('META')) return 'META_CONTENT';
  if (provider.includes('TELEGRAM') || channel === 'TELEGRAM') return 'TELEGRAM_MESSAGE';
  return `COMMUNICATION_${channel.replace(/[^A-Z0-9_]/g, '_') || 'OTHER'}`;
}

async function saveNormalizedTemplate(prisma: Db, input: {
  id: string; code: string; name: string; family: string; locale: string; status: string;
  body: string | null; variables: unknown; actorId?: string | null; changeNote?: string;
}) {
  const now = ts();
  const definition = await prisma.orm.documents.TemplateDefinition.where({ id: input.id } as any).first().catch(() => null) as any;
  if (!definition) {
    await prisma.orm.documents.TemplateDefinition.create({
      id: input.id, family: input.family, code: input.code, name: input.name,
      locale: input.locale, status: input.status, ownerId: input.actorId ?? null,
      createdAt: now, updatedAt: now,
    } as any);
  } else {
    await prisma.orm.documents.TemplateDefinition.where({ id: input.id }).update({
      name: input.name, status: input.status, updatedAt: now,
    } as any);
  }
  if (input.body !== null) {
    const revisions = await prisma.orm.documents.TemplateRevision.where({ definitionId: input.id } as any).all() as any[];
    const revision = revisions.reduce((maximum, row) => Math.max(maximum, Number(row.revision) || 0), 0) + 1;
    const { createHash } = await import('node:crypto');
    await prisma.orm.documents.TemplateRevision.create({
      id: newId(), definitionId: input.id, revision, contentType: 'text/html', body: input.body,
      checksumSha256: createHash('sha256').update(input.body).digest('hex'),
      changeNote: input.changeNote ?? null, createdById: input.actorId ?? null, createdAt: now,
    } as any);
    const variables = input.variables && typeof input.variables === 'object' && !Array.isArray(input.variables)
      ? input.variables as Record<string, unknown>
      : {};
    for (const [key, value] of Object.entries(variables)) {
      const prior = await prisma.orm.documents.TemplateVariable.where({ definitionId: input.id, key } as any).first().catch(() => null);
      const row = {
        valueType: typeof value === 'string' ? 'STRING' : typeof value === 'number' ? 'NUMBER' : typeof value === 'boolean' ? 'BOOLEAN' : 'JSON',
        required: false, source: 'INPUT', validation: null, defaultValue: value == null ? null : String(value), updatedAt: now,
      };
      if (prior) await prisma.orm.documents.TemplateVariable.where({ id: (prior as any).id }).update(row as any);
      else await prisma.orm.documents.TemplateVariable.create({ id: newId(), definitionId: input.id, key, ...row, createdAt: now } as any);
    }
  }
}

export default function communicationsTemplatesRouter(prisma: Db) {
  const router = Router();
  router.use(requireAuth);

  router.get('/', requireAccess('communications.templates.manage', ['ADMIN', 'SUPER_ADMIN', 'MANAGER']), async (req, res) => {
    const channel = req.query.channel ? String(req.query.channel) : undefined;
    const status = req.query.status ? String(req.query.status) : undefined;
    let templates = await prisma.orm.communications.CommunicationTemplate
      .orderBy((t: any) => t.updatedAt.desc()).limit(300).all().then((rows: any[]) => rows, () => [] as any[]) as any[];
    if (channel) templates = templates.filter((t) => String(t.channel).toUpperCase() === channel.toUpperCase());
    if (status) templates = templates.filter((t) => String(t.status).toUpperCase() === status.toUpperCase());
    res.json({ templates });
  });

  router.post('/', requireAccess('communications.templates.manage', ['ADMIN', 'SUPER_ADMIN']), async (req: AuthRequest, res) => {
    const body = templateSchema.parse(req.body);
    // New templates can only be drafts; approval is a separate, audited action.
    if (body.status && !['DRAFT', 'PENDING_APPROVAL'].includes(body.status)) {
      return res.status(400).json({ error: 'Create templates as DRAFT or PENDING_APPROVAL; approval is a separate action' });
    }
    const template = await prisma.orm.communications.CommunicationTemplate.create({
      id: newId(), channel: body.channel, provider: body.provider ?? null, name: body.name,
      language: body.language ?? 'en', status: body.status ?? 'DRAFT', externalId: body.externalId ?? null,
      body: body.body ?? null, variables: (body.variables ?? null) as any, metadata: (body.metadata ?? null) as any,
      createdById: req.user?.sub ?? null, createdAt: ts(), updatedAt: ts(),
    } as any);
    await saveNormalizedTemplate(prisma, {
      id: template.id, code: template.id, name: body.name,
      family: templateFamily(body), locale: String(body.language || 'en'), status: body.status ?? 'DRAFT',
      body: body.body ?? null, variables: body.variables, actorId: req.user?.sub,
      changeNote: 'Initial communication template revision',
    });
    await logAudit({
      actorId: req.user?.sub, actorRole: req.user?.role as any,
      action: 'communications.template.create', entity: 'CommunicationTemplate', entityId: template.id,
      meta: { channel: template.channel, name: template.name, status: template.status },
    });
    res.status(201).json({ template });
  });

  router.patch('/:id', requireAccess('communications.templates.manage', ['ADMIN', 'SUPER_ADMIN']), async (req: AuthRequest, res) => {
    const body = patchSchema.parse(req.body);
    const existing = await prisma.orm.communications.CommunicationTemplate.where({ id: req.params.id } as any).first().catch(() => null) as any;
    if (!existing) return res.status(404).json({ error: 'Not found' });
    if (body.status && !['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'ARCHIVED'].includes(body.status)) {
      return res.status(400).json({ error: 'Unsupported template status' });
    }
    if (body.status && body.status !== existing.status) {
      // Providers that cannot manage templates (e.g. Meta templates are
      // approved in Business Manager) must never be locally marked APPROVED.
      const provider = body.provider ?? existing.provider;
      if (body.status === 'APPROVED' && provider && !getProviderCapabilities(provider).manage_templates) {
        throw new ProviderCapabilityError(String(provider), 'manage_templates');
      }
      if (['APPROVED', 'REJECTED', 'ARCHIVED'].includes(body.status) && req.user?.role !== 'SUPER_ADMIN' && req.user?.role !== 'ADMIN') {
        return res.status(403).json({ error: 'Only ADMIN/SUPER_ADMIN may change template approval state' });
      }
    }
    const patch: Record<string, unknown> = { updatedAt: ts() };
    for (const key of ['channel', 'provider', 'name', 'language', 'status', 'externalId', 'body', 'variables', 'metadata'] as const) {
      if (key in body) patch[key] = key === 'variables' || key === 'metadata' ? ((body as any)[key] ?? null) as any : (body as any)[key] ?? null;
    }
    const template = await prisma.orm.communications.CommunicationTemplate.where({ id: existing.id }).update(patch as any);
    const merged = { ...existing, ...(template as any) };
    await saveNormalizedTemplate(prisma, {
      id: existing.id, code: existing.id, name: String(merged.name),
      family: templateFamily(merged), locale: String(merged.language || 'en'), status: String(merged.status),
      body: 'body' in body ? String(body.body ?? '') : null,
      variables: 'variables' in body ? body.variables : undefined,
      actorId: req.user?.sub, changeNote: 'Communication template update',
    });
    await logAudit({
      actorId: req.user?.sub, actorRole: req.user?.role as any,
      action: 'communications.template.update', entity: 'CommunicationTemplate', entityId: existing.id,
      meta: { fields: Object.keys(patch), status: (template as any)?.status ?? existing.status },
    });
    res.json({ template });
  });

  router.delete('/:id', requireAccess('communications.templates.manage', ['ADMIN', 'SUPER_ADMIN']), async (req: AuthRequest, res) => {
    const existing = await prisma.orm.communications.CommunicationTemplate.where({ id: req.params.id } as any).first().catch(() => null) as any;
    if (!existing) return res.status(404).json({ error: 'Not found' });
    // Outbound template sends require APPROVED rows; hard-delete approved
    // templates is blocked so history/audit stays meaningful.
    if (String(existing.status).toUpperCase() === 'APPROVED') {
      await prisma.orm.communications.CommunicationTemplate.where({ id: existing.id }).update({ status: 'ARCHIVED', updatedAt: ts() } as any);
      await logAudit({
        actorId: req.user?.sub, actorRole: req.user?.role as any,
        action: 'communications.template.archive', entity: 'CommunicationTemplate', entityId: existing.id,
        meta: { name: existing.name },
      });
      return res.json({ ok: true, archived: true });
    }
    // Definitions and revisions are historical records; deleting the
    // compatibility row would orphan the authoritative normalized template.
    await prisma.orm.communications.CommunicationTemplate.where({ id: existing.id }).update({ status: 'ARCHIVED', updatedAt: ts() } as any);
    await prisma.orm.documents.TemplateDefinition.where({ id: existing.id }).update({ status: 'ARCHIVED', updatedAt: ts() } as any).catch(() => null);
    await logAudit({
      actorId: req.user?.sub, actorRole: req.user?.role as any,
      action: 'communications.template.archive', entity: 'CommunicationTemplate', entityId: existing.id,
      meta: { name: existing.name },
    });
    res.json({ ok: true, archived: true });
  });

  return router;
}
