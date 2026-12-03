import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../../../db';
import { newId, ts } from '../../../prisma/db';
import { requireAuth, type AuthRequest } from '../../../shared/middleware/auth';
import { requireAccess } from '../../../shared/middleware/roles';
import { getConfig } from '../../../shared/services/runtimeConfig';
import { canAccessAccount } from '../services/access';
import { assertCapability } from '../services/capabilities';
import { readProviderSecret } from '../services/providerSecrets';
import { sendMail as sendZohoMail } from '../services/zohoMail';
import { sendWhatsAppText } from '../services/whatsappCloud';
import { sendMetaMessage, type MetaNetwork } from '../services/metaSocial';
import { sendText as sendTelegramText } from '../services/telegram';

const VIEW_ROLES = ['ADMIN', 'MANAGER', 'SUPER_ADMIN'];

export default function providerWorkspacesRouter(prisma: Db) {
  const router = Router();
  router.use(requireAuth, requireAccess('communications.inbox.view', VIEW_ROLES));

  async function allowedConnectionIds(req: AuthRequest, scope: 'read' | 'respond' = 'read') {
    const accounts = await prisma.orm.communications.CommunicationAccount.limit(500).all()
      .then((rows: any[]) => rows, () => [] as any[]) as any[];
    const allowed = new Set<string>();
    for (const account of accounts) {
      if (await canAccessAccount(prisma, req.user, String(account.id), scope)) allowed.add(String(account.connectionId));
    }
    return allowed;
  }

  const readableConnectionIds = (req: AuthRequest) => allowedConnectionIds(req, 'read');

  router.get('/zoho/mailboxes', async (req: AuthRequest, res) => {
    const allowed = await readableConnectionIds(req);
    const rows = await prisma.orm.communications_zoho.ZohoMailbox.orderBy((row: any) => row.emailAddress.asc()).limit(300).all()
      .then((items: any[]) => items, () => [] as any[]) as any[];
    res.json({ mailboxes: rows.filter((row) => allowed.has(String(row.connectionId))) });
  });

  router.get('/zoho/mailboxes/:mailboxId/messages', async (req: AuthRequest, res) => {
    const mailbox = await prisma.orm.communications_zoho.ZohoMailbox.where({ id: req.params.mailboxId } as any).first().catch(() => null) as any;
    if (!mailbox) return res.status(404).json({ error: 'Zoho mailbox not found' });
    if (!(await readableConnectionIds(req)).has(String(mailbox.connectionId))) return res.sendStatus(403);
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const messages = await prisma.orm.communications_zoho.ZohoMessage.where({ mailboxId: mailbox.id } as any)
      .orderBy((row: any) => row.receivedAt.desc()).limit(limit).all().then((items: any[]) => items, () => [] as any[]);
    res.json({ mailbox, messages });
  });

  router.get('/whatsapp/phones', async (req: AuthRequest, res) => {
    const allowed = await readableConnectionIds(req);
    const accounts = await prisma.orm.communications_whatsapp.WhatsAppBusinessAccount.limit(300).all()
      .then((rows: any[]) => rows, () => [] as any[]) as any[];
    const visible = accounts.filter((account) => allowed.has(String(account.connectionId)));
    const ids = new Set(visible.map((account) => String(account.id)));
    const phones = await prisma.orm.communications_whatsapp.WhatsAppPhoneNumber.limit(500).all()
      .then((rows: any[]) => rows, () => [] as any[]) as any[];
    res.json({ accounts: visible, phones: phones.filter((phone) => ids.has(String(phone.businessAccountId))) });
  });

  router.get('/whatsapp/phones/:phoneId/messages', async (req: AuthRequest, res) => {
    const phone = await prisma.orm.communications_whatsapp.WhatsAppPhoneNumber.where({ id: req.params.phoneId } as any).first().catch(() => null) as any;
    if (!phone) return res.status(404).json({ error: 'WhatsApp phone number not found' });
    const business = await prisma.orm.communications_whatsapp.WhatsAppBusinessAccount.where({ id: phone.businessAccountId } as any).first().catch(() => null) as any;
    if (!business || !(await readableConnectionIds(req)).has(String(business.connectionId))) return res.sendStatus(403);
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const messages = await prisma.orm.communications_whatsapp.WhatsAppMessage.where({ phoneNumberId: phone.id } as any)
      .orderBy((row: any) => row.createdAt.desc()).limit(limit).all().then((items: any[]) => items, () => [] as any[]);
    res.json({ phone, messages });
  });

  router.get('/meta/pages', async (req: AuthRequest, res) => {
    const allowed = await readableConnectionIds(req);
    const pages = await prisma.orm.communications_meta.MetaFacebookPage.limit(500).all()
      .then((rows: any[]) => rows, () => [] as any[]) as any[];
    res.json({ pages: pages.filter((row) => allowed.has(String(row.connectionId))) });
  });

  router.get('/meta/instagram-accounts', async (req: AuthRequest, res) => {
    const allowed = await readableConnectionIds(req);
    const accounts = await prisma.orm.communications_meta.MetaInstagramAccount.limit(500).all()
      .then((rows: any[]) => rows, () => [] as any[]) as any[];
    res.json({ accounts: accounts.filter((row) => allowed.has(String(row.connectionId))) });
  });

  router.get('/meta/posts', async (req: AuthRequest, res) => {
    const allowed = await readableConnectionIds(req);
    const [pages, instagram, posts] = await Promise.all([
      prisma.orm.communications_meta.MetaFacebookPage.limit(500).all().then((rows: any[]) => rows, () => [] as any[]),
      prisma.orm.communications_meta.MetaInstagramAccount.limit(500).all().then((rows: any[]) => rows, () => [] as any[]),
      prisma.orm.communications_meta.MetaPost.orderBy((row: any) => row.createdAt.desc()).limit(500).all().then((rows: any[]) => rows, () => [] as any[]),
    ]);
    const visibleIds = new Set([
      ...pages.filter((row: any) => allowed.has(String(row.connectionId))).map((row: any) => String(row.id)),
      ...instagram.filter((row: any) => allowed.has(String(row.connectionId))).map((row: any) => String(row.id)),
    ]);
    const visiblePosts = (posts as any[]).filter((post) => visibleIds.has(String(post.pageId || post.instagramAccountId)));
    const ids = new Set(visiblePosts.map((post) => String(post.id)));
    const insights = await prisma.orm.communications_meta.MetaPostInsightSnapshot.limit(1000).all()
      .then((rows: any[]) => rows, () => [] as any[]) as any[];
    res.json({ posts: visiblePosts, insights: insights.filter((row) => ids.has(String(row.postId))) });
  });

  router.get('/meta/accounts/:accountId/messages', async (req: AuthRequest, res) => {
    const accountId = String(req.params.accountId);
    const page = await prisma.orm.communications_meta.MetaFacebookPage.where({ id: accountId } as any).first().catch(() => null) as any;
    const instagram = page ? null : await prisma.orm.communications_meta.MetaInstagramAccount.where({ id: accountId } as any).first().catch(() => null) as any;
    const account = page || instagram;
    if (!account) return res.status(404).json({ error: 'Meta account not found' });
    if (!(await readableConnectionIds(req)).has(String(account.connectionId))) return res.sendStatus(403);
    const messages = await prisma.orm.communications_meta.MetaDirectMessage.where({ accountId } as any)
      .orderBy((row: any) => row.sentAt.desc()).limit(200).all().then((rows: any[]) => rows, () => [] as any[]);
    res.json({ account, messages });
  });

  router.get('/telegram/bots', async (req: AuthRequest, res) => {
    const allowed = await readableConnectionIds(req);
    const bots = await prisma.orm.communications_telegram.TelegramBot.limit(300).all()
      .then((rows: any[]) => rows, () => [] as any[]) as any[];
    res.json({ bots: bots.filter((row) => allowed.has(String(row.connectionId))) });
  });

  router.get('/telegram/bots/:botId/chats', async (req: AuthRequest, res) => {
    const bot = await prisma.orm.communications_telegram.TelegramBot.where({ id: req.params.botId } as any).first().catch(() => null) as any;
    if (!bot) return res.status(404).json({ error: 'Telegram bot not found' });
    if (!(await readableConnectionIds(req)).has(String(bot.connectionId))) return res.sendStatus(403);
    const chats = await prisma.orm.communications_telegram.TelegramChat.where({ botId: bot.id } as any)
      .orderBy((row: any) => row.updatedAt.desc()).limit(500).all().then((rows: any[]) => rows, () => [] as any[]);
    res.json({ bot, chats });
  });

  router.get('/telegram/chats/:chatId/messages', async (req: AuthRequest, res) => {
    const chat = await prisma.orm.communications_telegram.TelegramChat.where({ id: req.params.chatId } as any).first().catch(() => null) as any;
    if (!chat) return res.status(404).json({ error: 'Telegram chat not found' });
    const bot = await prisma.orm.communications_telegram.TelegramBot.where({ id: chat.botId } as any).first().catch(() => null) as any;
    if (!bot || !(await readableConnectionIds(req)).has(String(bot.connectionId))) return res.sendStatus(403);
    const messages = await prisma.orm.communications_telegram.TelegramMessage.where({ chatId: chat.id } as any)
      .orderBy((row: any) => row.sentAt.asc()).limit(500).all().then((rows: any[]) => rows, () => [] as any[]);
    res.json({ chat, messages });
  });

  router.post('/zoho/mailboxes/:mailboxId/messages', requireAccess('communications.inbox.respond', VIEW_ROLES), async (req: AuthRequest, res) => {
    const body = z.object({ to: z.string().email(), subject: z.string().min(1).max(998), body: z.string().min(1).max(100_000), html: z.string().max(200_000).optional() }).parse(req.body);
    const mailbox = await prisma.orm.communications_zoho.ZohoMailbox.where({ id: req.params.mailboxId } as any).first().catch(() => null) as any;
    if (!mailbox) return res.status(404).json({ error: 'Zoho mailbox not found' });
    const accounts = await prisma.orm.communications.CommunicationAccount.where({ connectionId: mailbox.connectionId } as any).limit(100).all()
      .then((rows: any[]) => rows, () => [] as any[]) as any[];
    const account = accounts.find((row) => String(row.provider).toUpperCase().includes('ZOHO'));
    if (!account || !(await canAccessAccount(prisma, req.user, String(account.id), 'respond'))) return res.sendStatus(403);
    try {
      const result = await sendZohoMail(prisma, { connectionId: mailbox.connectionId, accountId: account.id, to: body.to,
        subject: body.subject, body: body.body, html: body.html, from: mailbox.emailAddress, actorId: req.user?.sub });
      return res.status(202).json({ message: result });
    } catch (error) { return res.status(502).json({ error: error instanceof Error ? error.message : 'Zoho send failed' }); }
  });

  router.post('/whatsapp/phones/:phoneId/messages', requireAccess('communications.inbox.respond', VIEW_ROLES), async (req: AuthRequest, res) => {
    const body = z.object({ to: z.string().min(5).max(32), text: z.string().min(1).max(4096) }).parse(req.body);
    const phone = await prisma.orm.communications_whatsapp.WhatsAppPhoneNumber.where({ id: req.params.phoneId } as any).first().catch(() => null) as any;
    if (!phone) return res.status(404).json({ error: 'WhatsApp phone number not found' });
    const business = await prisma.orm.communications_whatsapp.WhatsAppBusinessAccount.where({ id: phone.businessAccountId } as any).first().catch(() => null) as any;
    if (!business || !(await allowedConnectionIds(req, 'respond')).has(String(business.connectionId))) return res.sendStatus(403);
    try {
      assertCapability('WHATSAPP_META', 'respond');
      const token = await readProviderSecret(prisma, business.connectionId, 'ACCESS_TOKEN') || getConfig('WHATSAPP_ACCESS_TOKEN');
      if (!token) return res.status(400).json({ error: 'WhatsApp access token is not configured' });
      const result = await sendWhatsAppText({ accessToken: token, phoneNumberId: phone.externalPhoneId, to: body.to, body: body.text });
      const providerId = String(result?.messages?.[0]?.id || '') || null;
      const message = await prisma.orm.communications_whatsapp.WhatsAppMessage.create({
        id: newId(), phoneNumberId: phone.id, externalMessageId: providerId, direction: 'OUTBOUND', recipient: body.to,
        messageType: 'TEXT', textBody: body.text, templateRevisionId: null, status: 'ACCEPTED', errorCode: null,
        sentAt: ts(), createdById: req.user?.sub ?? null, createdAt: ts(), updatedAt: ts(),
      } as any);
      return res.status(202).json({ message });
    } catch (error) { return res.status(502).json({ error: error instanceof Error ? error.message : 'WhatsApp send failed' }); }
  });

  router.post('/meta/accounts/:accountId/messages', requireAccess('communications.inbox.respond', VIEW_ROLES), async (req: AuthRequest, res) => {
    const body = z.object({ recipientId: z.string().min(1), text: z.string().min(1).max(2000) }).parse(req.body);
    const id = String(req.params.accountId);
    const page = await prisma.orm.communications_meta.MetaFacebookPage.where({ id } as any).first().catch(() => null) as any;
    const instagram = page ? null : await prisma.orm.communications_meta.MetaInstagramAccount.where({ id } as any).first().catch(() => null) as any;
    const account = page || instagram;
    if (!account) return res.status(404).json({ error: 'Meta account not found' });
    if (!(await allowedConnectionIds(req, 'respond')).has(String(account.connectionId))) return res.sendStatus(403);
    const network: MetaNetwork = page ? 'META_FACEBOOK' : 'META_INSTAGRAM';
    try {
      const result = await sendMetaMessage(prisma, { network, connectionId: account.connectionId, recipientId: body.recipientId, text: body.text, actorId: req.user?.sub });
      const message = await prisma.orm.communications_meta.MetaDirectMessage.create({
        id: newId(), connectionId: account.connectionId, network, accountId: id,
        externalMessageId: String(result?.messageId || '') || null, recipientId: body.recipientId,
        direction: 'OUTBOUND', textBody: body.text, status: 'SENT', sentAt: ts(), createdAt: ts(),
      } as any);
      return res.status(202).json({ message });
    } catch (error) { return res.status(502).json({ error: error instanceof Error ? error.message : 'Meta send failed' }); }
  });

  router.post('/telegram/chats/:chatId/messages', requireAccess('communications.inbox.respond', VIEW_ROLES), async (req: AuthRequest, res) => {
    const body = z.object({ text: z.string().min(1).max(4096) }).parse(req.body);
    const chat = await prisma.orm.communications_telegram.TelegramChat.where({ id: req.params.chatId } as any).first().catch(() => null) as any;
    if (!chat) return res.status(404).json({ error: 'Telegram chat not found' });
    const bot = await prisma.orm.communications_telegram.TelegramBot.where({ id: chat.botId } as any).first().catch(() => null) as any;
    if (!bot || !(await allowedConnectionIds(req, 'respond')).has(String(bot.connectionId))) return res.sendStatus(403);
    try {
      const result = await sendTelegramText(prisma, { connectionId: bot.connectionId, chatId: chat.externalChatId, text: body.text, actorId: req.user?.sub });
      return res.status(202).json({ messageId: result.messageId, chatId: result.chatId });
    } catch (error) { return res.status(502).json({ error: error instanceof Error ? error.message : 'Telegram send failed' }); }
  });

  return router;
}
