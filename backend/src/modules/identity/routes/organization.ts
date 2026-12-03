import { Router } from 'express';
import { z } from 'zod';
import prisma from '../../../db';
import { newId, ts } from '../../../prisma/db';
import { requireAuth } from '../../../shared/middleware/auth';
import { requireAccess } from '../../../shared/middleware/roles';

const entityInput = z.object({
  legalName: z.string().trim().min(2),
  displayName: z.string().trim().min(2),
  registrationNumber: z.string().trim().min(2).nullable().optional(),
  taxIdentifier: z.string().trim().nullable().optional(),
  countryCode: z.string().regex(/^[A-Z]{2}$/).default('KE'),
  baseCurrency: z.string().regex(/^[A-Z]{3}$/).default('KES'),
});

const unitInput = z.object({
  legalEntityId: z.string().min(1),
  code: z.string().trim().min(2),
  name: z.string().trim().min(2),
  description: z.string().trim().nullable().optional(),
  managerId: z.string().trim().nullable().optional(),
});

const assignmentInput = z.object({
  employeeId: z.string().min(1),
  legalEntityId: z.string().min(1),
  businessUnitId: z.string().min(1).nullable().optional(),
  departmentId: z.string().min(1).nullable().optional(),
  officeId: z.string().min(1).nullable().optional(),
  positionId: z.string().min(1).nullable().optional(),
  managerId: z.string().min(1).nullable().optional(),
  allocationPct: z.number().positive().max(100).default(100),
  isPrimary: z.boolean().default(true),
  validFrom: z.string().datetime().optional(),
});

const agentAssignmentInput = z.object({
  agentId: z.string().min(1),
  legalEntityId: z.string().min(1),
  businessUnitId: z.string().min(1).nullable().optional(),
  departmentId: z.string().min(1).nullable().optional(),
  officeId: z.string().min(1).nullable().optional(),
  authorityLevel: z.enum(['READ_ONLY', 'RECOMMEND', 'EXECUTE_LOW_RISK', 'APPROVAL_REQUIRED']).default('APPROVAL_REQUIRED'),
  validFrom: z.string().datetime().optional(),
});

export default function organizationRouter() {
  const router = Router();
  const manage = [requireAuth, requireAccess('organization.manage', ['ADMIN'])];

  router.get('/entities', ...manage, async (_req, res, next) => {
    try {
      res.json(await prisma.orm.organization.LegalEntity.orderBy((row) => row.displayName.asc()).all());
    } catch (error) { next(error); }
  });

  router.post('/entities', ...manage, async (req, res, next) => {
    try {
      const input = entityInput.parse(req.body);
      const now = ts();
      const entity = await prisma.orm.organization.LegalEntity.create({
        id: newId(), ...input, registrationNumber: input.registrationNumber ?? null,
        taxIdentifier: input.taxIdentifier ?? null, status: 'ACTIVE', createdAt: now, updatedAt: now,
      } as any);
      res.status(201).json(entity);
    } catch (error) { next(error); }
  });

  router.get('/business-units', ...manage, async (req, res, next) => {
    try {
      const legalEntityId = typeof req.query.legalEntityId === 'string' ? req.query.legalEntityId : undefined;
      const units = legalEntityId
        ? await prisma.orm.organization.BusinessUnit
            .where((row) => row.legalEntityId.eq(legalEntityId))
            .orderBy((row) => row.name.asc()).all()
        : await prisma.orm.organization.BusinessUnit.orderBy((row) => row.name.asc()).all();
      res.json(units);
    } catch (error) { next(error); }
  });

  router.post('/business-units', ...manage, async (req, res, next) => {
    try {
      const input = unitInput.parse(req.body);
      const now = ts();
      const unit = await prisma.orm.organization.BusinessUnit.create({
        id: newId(), ...input, description: input.description ?? null, managerId: input.managerId ?? null,
        status: 'ACTIVE', validFrom: now, validTo: null, createdAt: now, updatedAt: now,
      } as any);
      res.status(201).json(unit);
    } catch (error) { next(error); }
  });

  router.get('/employee-assignments', ...manage, async (req, res, next) => {
    try {
      const employeeId = typeof req.query.employeeId === 'string' ? req.query.employeeId : undefined;
      const rows = employeeId
        ? await prisma.orm.organization.EmployeeOrgAssignment
            .where((row) => row.employeeId.eq(employeeId))
            .orderBy((row) => row.validFrom.desc()).limit(500).all()
        : await prisma.orm.organization.EmployeeOrgAssignment
            .orderBy((row) => row.validFrom.desc()).limit(500).all();
      res.json(rows);
    } catch (error) { next(error); }
  });

  router.post('/employee-assignments', ...manage, async (req, res, next) => {
    try {
      const input = assignmentInput.parse(req.body);
      const now = ts();
      const validFrom = input.validFrom ? ts(input.validFrom) : now;
      const row = await prisma.transaction(async (tx) => {
        const priorRows = await tx.orm.organization.EmployeeOrgAssignment
          .where((assignment) => assignment.employeeId.eq(input.employeeId)).all();
        const currentPrimary = (priorRows as any[]).find((assignment) => assignment.isPrimary && !assignment.validTo);
        if (currentPrimary && new Date(validFrom).getTime() < new Date(currentPrimary.validFrom).getTime()) {
          throw Object.assign(new Error('Assignment start date cannot precede the current primary assignment'), { statusCode: 400 });
        }
        if (currentPrimary) await tx.orm.organization.EmployeeOrgAssignment
          .where({ id: currentPrimary.id }).update({ validTo: validFrom, updatedAt: now } as any);
        return tx.orm.organization.EmployeeOrgAssignment.create({
          id: newId(), ...input, businessUnitId: input.businessUnitId ?? null,
          departmentId: input.departmentId ?? null, officeId: input.officeId ?? null,
          positionId: input.positionId ?? null, managerId: input.managerId ?? null,
          validFrom, validTo: null, createdAt: now, updatedAt: now,
        } as any);
      });
      res.status(201).json(row);
    } catch (error) { next(error); }
  });

  router.get('/agent-assignments', ...manage, async (req, res, next) => {
    try {
      const agentId = typeof req.query.agentId === 'string' ? req.query.agentId : undefined;
      const rows = agentId
        ? await prisma.orm.organization.AgentOrgAssignment
            .where((row) => row.agentId.eq(agentId))
            .orderBy((row) => row.validFrom.desc()).limit(500).all()
        : await prisma.orm.organization.AgentOrgAssignment
            .orderBy((row) => row.validFrom.desc()).limit(1000).all();
      res.json(rows);
    } catch (error) { next(error); }
  });

  router.post('/agent-assignments', ...manage, async (req, res, next) => {
    try {
      const input = agentAssignmentInput.parse(req.body);
      const now = ts();
      const validFrom = input.validFrom ? ts(input.validFrom) : now;
      const row = await prisma.transaction(async (tx) => {
        const priorRows = await tx.orm.organization.AgentOrgAssignment
          .where((assignment) => assignment.agentId.eq(input.agentId)).all();
        const currentEntityAssignment = (priorRows as any[]).find((assignment) =>
          assignment.active && !assignment.validTo && assignment.legalEntityId === input.legalEntityId,
        );
        if (currentEntityAssignment && new Date(validFrom).getTime() < new Date(currentEntityAssignment.validFrom).getTime()) {
          throw Object.assign(new Error('Assignment start date cannot precede the current agent assignment'), { statusCode: 400 });
        }
        if (currentEntityAssignment) await tx.orm.organization.AgentOrgAssignment
          .where({ id: currentEntityAssignment.id }).update({ active: false, validTo: validFrom, updatedAt: now } as any);
        return tx.orm.organization.AgentOrgAssignment.create({
          id: newId(), ...input, businessUnitId: input.businessUnitId ?? null,
          departmentId: input.departmentId ?? null, officeId: input.officeId ?? null,
          active: true, validFrom, validTo: null, createdAt: now, updatedAt: now,
        } as any);
      });
      res.status(201).json(row);
    } catch (error) { next(error); }
  });

  router.get('/warehouse-scopes', ...manage, async (_req, res, next) => {
    try {
      const scopes = await prisma.orm.warehouse.DimOrganization
        .where((row) => row.isCurrent.eq(true))
        .orderBy((row) => row.legalEntityName.asc()).all();
      res.json(scopes);
    } catch (error) { next(error); }
  });

  return router;
}
