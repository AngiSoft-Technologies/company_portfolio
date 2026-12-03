import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, AuthRequest } from '../../../shared/middleware/auth';
import { requireAccess } from '../../../shared/middleware/roles';
import db, { type Db, type Tx } from '../../../db';
import { ts, newId } from '../../../prisma/db';
import { publicFormLimiter } from '../../../shared/middleware/rateLimiter';

const createSchema = z.object({
    title: z.string().min(1),
    description: z.string().nullable().optional(),
    audience: z.string().default('clients'),
    status: z.string().default('draft'),
    questions: z.array(z.object({
        id: z.string().optional(),
        type: z.string(),
        label: z.string(),
        options: z.array(z.string()).optional(),
        required: z.boolean().optional()
    }))
});

const withResponseCount = (query: any) => query
    .include('surveyResponses', (r: any) => r.count());

const questionSchema = z.array(z.object({
    id: z.string().optional(), type: z.string().min(1).max(40), label: z.string().min(1).max(500),
    options: z.array(z.string().max(500)).optional(), required: z.boolean().optional(),
})).max(200);

const loadQuestions = async (prisma: Db, surveyId: string) => {
    const questions = await prisma.orm.crm.SurveyQuestion.where({ surveyId } as any)
        .orderBy((q: any) => q.sortOrder.asc()).all() as any[];
    const rows = await Promise.all(questions.map(async (q) => {
        const options = await prisma.orm.crm.SurveyQuestionOption.where({ questionId: q.id } as any)
            .orderBy((option: any) => option.sortOrder.asc()).all() as any[];
        return { id: q.sourceKey ?? q.id, type: q.type, label: q.label, required: q.required, options: options.map((o) => o.value) };
    }));
    return rows;
};

const toSurveyRow = async (s: any, prisma: Db) => {
    const { surveyResponses, ...rest } = s;
    return { ...rest, questions: await loadQuestions(prisma, s.id), _count: { responses: surveyResponses } };
};

async function replaceQuestions(tx: Tx, surveyId: string, questions: z.infer<typeof questionSchema>) {
    const existing = await tx.orm.crm.SurveyQuestion.where({ surveyId } as any).all() as any[];
    for (const row of existing) await tx.orm.crm.SurveyQuestion.where({ id: row.id }).delete();
    for (const [sortOrder, question] of questions.entries()) {
        const id = newId();
        await tx.orm.crm.SurveyQuestion.create({
            id, surveyId, sourceKey: question.id ?? null, sortOrder, type: question.type,
            label: question.label, required: question.required ?? false,
        } as any);
        for (const [optionOrder, value] of (question.options ?? []).entries()) {
            await tx.orm.crm.SurveyQuestionOption.create({ id: newId(), questionId: id, sortOrder: optionOrder, value } as any);
        }
    }
}

async function shapeAnswers(prisma: Db, response: any) {
    const rows = await prisma.orm.crm.SurveyAnswer.where({ responseId: response.id } as any).all() as any[];
    const answers: Record<string, unknown> = {};
    for (const row of rows) {
        if (row.valueType === 'array') {
            const selections = await prisma.orm.crm.SurveyAnswerSelection.where({ answerId: row.id } as any).all() as any[];
            answers[row.answerKey] = selections.map((item) => item.selectedText);
        } else {
            try { answers[row.answerKey] = JSON.parse(row.valueText ?? 'null'); }
            catch { answers[row.answerKey] = row.valueText; }
        }
    }
    return { ...response, answers };
}

export default function surveysRouter(prisma: Db = db) {
    const router = Router();

    router.get('/', requireAuth, requireAccess('surveys.view', ['ADMIN', 'MARKETING']), async (req: AuthRequest, res) => {
        const surveys = await withResponseCount(prisma.orm.crm.Survey)
            .orderBy((s: any) => s.createdAt.desc())
            .all();
        res.json(await Promise.all(surveys.map((survey: any) => toSurveyRow(survey, prisma))));
    });

    router.get('/active', async (req, res) => {
        const surveys = await prisma.orm.crm.Survey
            .where({ status: 'active' })
            .orderBy((s: any) => s.createdAt.desc())
            .all();
        res.json(await Promise.all(surveys.map(async (survey: any) => ({ ...survey, questions: await loadQuestions(prisma, survey.id) }))));
    });

    router.get('/:id', async (req, res) => {
        const survey = await withResponseCount(prisma.orm.crm.Survey.where({ id: req.params.id })).first();
        if (!survey) return res.status(404).json({ error: 'Not found' });
        res.json(await toSurveyRow(survey, prisma));
    });

    router.get('/:id/responses', requireAuth, requireAccess('surveys.view_responses', ['ADMIN', 'MARKETING']), async (req: AuthRequest, res) => {
        const responses = await prisma.orm.crm.SurveyResponse
            .where({ surveyId: req.params.id })
            .orderBy((r: any) => r.createdAt.desc())
            .all();
        res.json(await Promise.all(responses.map((response: any) => shapeAnswers(prisma, response))));
    });

    router.post('/', requireAuth, requireAccess('surveys.create', ['ADMIN', 'MARKETING']), async (req: AuthRequest, res) => {
        const parsed = createSchema.safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
        const survey = await prisma.transaction(async (tx) => {
            const created = await tx.orm.crm.Survey.create({
                id: newId(), title: parsed.data.title, description: parsed.data.description ?? null,
                audience: parsed.data.audience, status: parsed.data.status,
            } as any);
            await replaceQuestions(tx, created.id, parsed.data.questions);
            return created;
        });
        res.status(201).json({ ...survey, questions: await loadQuestions(prisma, survey.id) });
    });

    router.put('/:id', requireAuth, requireAccess('surveys.update', ['ADMIN', 'MARKETING']), async (req: AuthRequest, res) => {
        const parsed = createSchema.partial().safeParse(req.body);
        if (!parsed.success) return res.status(400).json({ error: parsed.error.issues });
        const payload: any = {};
        for (const [k, v] of Object.entries(parsed.data)) {
            if (v === undefined) continue;
            payload[k] = v;
        }
        if (parsed.data.status === 'active') payload.publishedAt = ts();
        if (parsed.data.status === 'closed') payload.closedAt = ts();
        const survey = await prisma.transaction(async (tx) => {
            const existing = await tx.orm.crm.Survey.where({ id: req.params.id }).first() as any;
            if (!existing) throw new Error('Survey not found');
            if (parsed.data.questions !== undefined) {
                if (existing.status !== 'draft') throw new Error('Questions cannot change after a survey is active');
                const response = await tx.orm.crm.SurveyResponse.where({ surveyId: existing.id } as any).first();
                if (response) throw new Error('Questions cannot change after responses have been recorded');
                await replaceQuestions(tx, existing.id, parsed.data.questions);
            }
            return Object.keys(payload).length
                ? tx.orm.crm.Survey.where({ id: req.params.id }).update(payload)
                : existing;
        });
        res.json({ ...survey, questions: await loadQuestions(prisma, survey.id) });
    });

    router.post('/:id/respond', publicFormLimiter, async (req, res) => {
        const parsedAnswers = z.object({ answers: z.record(z.string(), z.unknown()), respondentId: z.string().nullable().optional() }).safeParse(req.body);
        if (!parsedAnswers.success) return res.status(400).json({ error: 'Answers must be provided as an object' });
        const { answers, respondentId } = parsedAnswers.data;
        const survey = await prisma.orm.crm.Survey.where({ id: req.params.id }).first();
        if (!survey || survey.status !== 'active') return res.status(400).json({ error: 'Survey not active' });
        const questions = await prisma.orm.crm.SurveyQuestion.where({ surveyId: survey.id } as any).orderBy((q: any) => q.sortOrder.asc()).all() as any[];
        const knownKeys = new Set(questions.flatMap((question) => [question.id, question.sourceKey].filter(Boolean)));
        if (Object.keys(answers).some((key) => !knownKeys.has(key))) return res.status(400).json({ error: 'Answers include an unknown question' });
        const preparedAnswers: Array<{ question: any; answerKey: string; value: unknown; selected: string[]; options: any[] }> = [];
        for (const question of questions) {
            const key = question.sourceKey && answers[question.sourceKey] !== undefined ? question.sourceKey : question.id;
            const value = answers[key];
            if (question.required && (value === undefined || value === null || value === '')) {
                return res.status(400).json({ error: `Answer required for question ${key}` });
            }
            if (value === undefined || value === null) continue;
            const optionRows = await prisma.orm.crm.SurveyQuestionOption.where({ questionId: question.id } as any).all() as any[];
            const isMulti = question.type.toLowerCase() === 'multi';
            const isSelect = question.type.toLowerCase() === 'select';
            const selected: unknown[] = isMulti ? (Array.isArray(value) ? value : [value]) : isSelect ? [value] : [];
            const optionValues = new Set(optionRows.map((option) => option.value));
            if ((isMulti && !Array.isArray(value)) || ((isMulti || isSelect) && selected.some((item) =>
                typeof item !== 'string' || (optionValues.size > 0 && !optionValues.has(item))))) {
                return res.status(400).json({ error: `Invalid option selected for question ${key}` });
            }
            preparedAnswers.push({ question, answerKey: question.sourceKey ?? question.id, value, selected: selected as string[], options: optionRows });
        }
        const response = await prisma.transaction(async (tx) => {
            const created = await tx.orm.crm.SurveyResponse.create({ id: newId(), surveyId: survey.id, respondentId: respondentId ?? null } as any);
            for (const item of preparedAnswers) {
                const isMulti = item.question.type.toLowerCase() === 'multi';
                const answerId = newId();
                await tx.orm.crm.SurveyAnswer.create({
                    id: answerId, responseId: created.id, questionId: item.question.id, answerKey: item.answerKey,
                    valueType: isMulti ? 'array' : typeof item.value,
                    valueText: isMulti ? null : JSON.stringify(item.value),
                } as any);
                if (item.selected.length) {
                    for (const selectedValue of item.selected) {
                        const option = item.options.find((row) => row.value === selectedValue);
                        await tx.orm.crm.SurveyAnswerSelection.create({ id: newId(), answerId, optionId: option?.id ?? null, selectedText: selectedValue } as any);
                    }
                }
            }
            return created;
        });
        res.status(201).json(await shapeAnswers(prisma, response));
    });

    router.delete('/:id', requireAuth, requireAccess('surveys.delete', ['ADMIN']), async (req: AuthRequest, res) => {
        await prisma.orm.crm.Survey.where({ id: req.params.id }).delete();
        res.json({ ok: true });
    });

    return router;
}
