import { Router } from 'express';
import { z } from 'zod';
import type { Db, Tx } from '../../../db';
import db from '../../../db';
import { ts } from '../../../prisma/db';
import { toMoney } from '../../billing/utils/money';
import { createResourceRouter } from '../services/resourceRouter';
import { CONTRACT_MACHINE } from '../services/stageMachines';
import { documentNumber, publicReference } from '../services/reference';

/**
 * Employment/client contract workflow: draft → approved → sent → signed →
 * active → expired|terminated, with cancellation from pre-active stages.
 */

const STAFF_VIEW = 'staff.view';
const STAFF_INVITE = 'staff.invite';
const STAFF_UPDATE = 'staff.update';
const STAFF_SUSPEND = 'staff.suspend';
const STAFF_ASSIGN = 'staff.assign_permissions';

const moneyish = z.union([z.number(), z.string()]);

const contractCreate = z.object({
  number: z.string().max(80).optional(),
  kind: z.string().max(40).default('employment'),
  title: z.string().min(2).max(200),
  partyName: z.string().max(200).nullable().optional(),
  partyEmail: z.string().email().nullable().optional(),
  employeeId: z.string().nullable().optional(),
  clientId: z.string().nullable().optional(),
  candidateId: z.string().nullable().optional(),
  offerId: z.string().nullable().optional(),
  requisitionId: z.string().nullable().optional(),
  valueAmount: moneyish.nullable().optional(),
  currency: z.string().length(3).default('KES'),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
  templateRevisionId: z.string().nullable().optional(),
  terms: z.record(z.string(), z.any()).nullable().optional(),
  notes: z.string().max(8000).nullable().optional(),
});

const moneyOrNull = (value: unknown) =>
  value === undefined || value === null ? null : toMoney(value as any);

const normalizeTerms = async (tx: Tx, contractId: string, terms: Record<string, unknown>, now: string) => {
  for (const [ordinal, [code, value]] of Object.entries(terms).entries()) {
    const valueType = value === null || value === undefined ? 'NULL' : Array.isArray(value) ? 'ARRAY' : typeof value === 'object' ? 'OBJECT' : typeof value;
    await tx.orm.documents.ContractTerm.create({
      id: `ct_${contractId}_${ordinal}_${code}`.slice(0, 120), contractId, code,
      label: code.replace(/[_-]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase()),
      valueType, valueText: JSON.stringify(value ?? null), ordinal, createdAt: now, updatedAt: now,
    } as any);
  }
};

const assertContractTemplate = async (tx: Tx, templateRevisionId: string | null | undefined, kind: string) => {
  if (!templateRevisionId) return;
  const revision = await tx.orm.documents.TemplateRevision.where({ id: templateRevisionId } as any).first() as any;
  if (!revision) throw new Error('Template revision not found');
  const definition = await tx.orm.documents.TemplateDefinition.where({ id: revision.definitionId } as any).first() as any;
  if (!definition) throw new Error('Template definition not found');
  const isNda = kind.toUpperCase().includes('NDA');
  const familyRecord = isNda
    ? await tx.orm.documents.NdaTemplate.where({ definitionId: definition.id } as any).first()
    : await tx.orm.documents.ContractTemplate.where({ definitionId: definition.id } as any).first();
  if (!familyRecord) throw new Error(`Template family ${definition.family} does not match contract kind ${kind}`);
};

const decorateContract = async (row: any, prisma: Db) => {
  const terms = await prisma.orm.documents.ContractTerm.where({ contractId: row.id } as any)
    .orderBy((term: any) => term.ordinal.asc()).all() as any[];
  return { ...row, terms: Object.fromEntries(terms.map((term) => {
    try { return [term.code, JSON.parse(term.valueText ?? 'null')]; }
    catch { return [term.code, term.valueText]; }
  })) };
};

const mapContract = (data: any) => {
  const out: Record<string, unknown> = { ...data };
  if ('valueAmount' in out) out.valueAmount = moneyOrNull(out.valueAmount);
  if ('currency' in out) out.currency = String(out.currency).toUpperCase();
  for (const field of ['startDate', 'endDate']) {
    if (field in out) out[field] = out[field] ? ts(String(out[field])) : null;
  }
  delete out.terms;
  return out;
};

export default function contractsRouter(prisma: Db = db) {
  return createResourceRouter(
    {
      model: 'Contract',
      entity: 'Contract',
      permissions: {
        view: STAFF_VIEW,
        create: STAFF_INVITE,
        update: STAFF_UPDATE,
        remove: STAFF_SUSPEND,
      },
      createSchema: contractCreate,
      buildCreate: (data, _req, now) => ({
        publicReference: publicReference('CTR'),
        number: data.number ?? documentNumber('CTR', new Date(now)),
        kind: data.kind,
        title: data.title,
        status: CONTRACT_MACHINE.initial,
        partyName: data.partyName ?? null,
        partyEmail: data.partyEmail ?? null,
        employeeId: data.employeeId ?? null,
        clientId: data.clientId ?? null,
        candidateId: data.candidateId ?? null,
        offerId: data.offerId ?? null,
        requisitionId: data.requisitionId ?? null,
        valueAmount: moneyOrNull(data.valueAmount),
        currency: String(data.currency).toUpperCase(),
        startDate: data.startDate ? ts(data.startDate) : null,
        endDate: data.endDate ? ts(data.endDate) : null,
        templateRevisionId: data.templateRevisionId ?? null,
        signedAt: null,
        approvedById: null,
        approvedAt: null,
        notes: data.notes ?? null,
        createdAt: now,
        updatedAt: now,
      }),
      buildUpdate: (data) => mapContract(data),
      afterCreate: async (tx, row, data) => {
        await assertContractTemplate(tx, data.templateRevisionId, data.kind);
        if (data.terms) await normalizeTerms(tx, row.id, data.terms, ts());
      },
      afterUpdate: async (tx, row, data) => {
        if (data.templateRevisionId !== undefined) await assertContractTemplate(tx, data.templateRevisionId, row.kind);
        if (data.terms === undefined) return;
        await tx.orm.documents.ContractTerm.where({ contractId: row.id } as any).delete();
        if (data.terms) await normalizeTerms(tx, row.id, data.terms, ts());
      },
      decorate: decorateContract,
      queryFields: ['status', 'kind', 'employeeId', 'clientId', 'candidateId', 'offerId'],
      transition: {
        machineName: 'Contract',
        machine: CONTRACT_MACHINE,
        permissionFor: (target) => {
          if (target === 'approved') return STAFF_ASSIGN;
          if (['cancelled', 'terminated'].includes(target)) return STAFF_SUSPEND;
          return STAFF_UPDATE;
        },
        patchFor: (target, existing, req, now, note) => ({
          ...(target === 'approved' ? { approvedById: req.user!.sub, approvedAt: now } : {}),
          ...(target === 'signed' ? { signedAt: now } : {}),
          ...(note ? { notes: note ? `${existing.notes ? `${existing.notes}\n` : ''}${note}` : existing.notes } : {}),
        }),
      },
    },
    prisma,
  );
}

export { contractCreate };
