/**
 * Zoho Mail adapter: OAuth, send and mailbox sync.
 *
 * All credentials come from runtimeConfig (ZOHO_CLIENT_ID / SECRET /
 * REDIRECT_URI) or the encrypted ProviderSecret vault. Missing config throws
 * a descriptive ProviderConfigurationError — the adapter never falls back to
 * a hard-coded credential and never logs a token or secret.
 */

import type { Db } from '../../../db';
import { newId, ts, tsMs } from '../../../prisma/db';
import { getConfig } from '../../../shared/services/runtimeConfig';
import { assertCapability } from './capabilities';
import { ProviderConfigurationError, readProviderSecret, storeProviderSecret } from './providerSecrets';
import { upsertConversation, upsertMessage, ingestInboundMessage } from './conversations';

const DEFAULT_SCOPES = [
  'ZohoMail.accounts.READ',
  'ZohoMail.folders.READ',
  'ZohoMail.messages.READ',
  'ZohoMail.messages.CREATE',
  'ZohoMail.organization.groups.READ',
  'ZOHOMAIL.PROTOCOL.IMAP',
  'ZOHOMAIL.PROTOCOL.POP',
  'openid',
  'profile',
  'email',
].join(',');

function accountsBase(): string {
  return String(getConfig('ZOHO_ACCOUNTS_BASE') || 'https://accounts.zoho.com').replace(/\/+$/, '');
}

function apiBase(): string {
  // The configured Zoho URL commonly includes `/api`; call sites append the
  // versioned `/api/...` path, so normalize it here to avoid `/api/api/...`.
  return String(getConfig('ZOHO_MAIL_API_BASE') || 'https://mail.zoho.com/api')
    .replace(/\/+$/, '')
    .replace(/\/api$/i, '');
}

function requiredConfig(key: string): string {
  const value = getConfig(key);
  if (!value || value === '__SET_IN_ADMIN__') throw new ProviderConfigurationError(`${key} is not configured`);
  return value;
}

function sanitizedHttpError(response: { status: number }, fallback: string): Error {
  const err: any = new Error(`${fallback} (HTTP ${response.status})`);
  err.status = response.status;
  return err; // Intentionally do not echo response bodies — they can echo tokens.
}

/** Build the Zoho accounts OAuth authorize URL (no secrets in the URL). */
export function buildZohoAuthorizeUrl(input: { state: string; scopes?: string; redirectUri?: string }): string {
  const clientId = requiredConfig('ZOHO_CLIENT_ID');
  const redirectUri = input.redirectUri || requiredConfig('ZOHO_REDIRECT_URI');
  const params = new URLSearchParams({
    scope: input.scopes || DEFAULT_SCOPES,
    client_id: clientId,
    response_type: 'code',
    access_type: 'offline',
    redirect_uri: redirectUri,
    state: input.state,
    prompt: 'consent',
  });
  return `${accountsBase()}/oauth/v2/auth?${params.toString()}`;
}

async function requestToken(params: Record<string, string>) {
  const body = new URLSearchParams({
    client_id: requiredConfig('ZOHO_CLIENT_ID'),
    client_secret: requiredConfig('ZOHO_CLIENT_SECRET'),
    ...params,
  });
  const response = await fetch(`${accountsBase()}/oauth/v2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const json: any = await response.json().catch(() => ({}));
  if (!response.ok || !json?.access_token) throw sanitizedHttpError(response, 'Zoho token request failed');
  return json as { access_token: string; refresh_token?: string; expires_in?: number; scope?: string; token_type?: string };
}

/** Exchange an authorization code and persist the refresh/access tokens encrypted. */
export async function exchangeZohoCode(prisma: Db, input: { connectionId: string; code: string; actorId?: string | null }) {
  if (!input.code) throw new ProviderConfigurationError('Zoho authorization code is missing');
  const connection = await prisma.orm.public.ProviderConnection.where({ id: input.connectionId } as any).first().catch(() => null) as any;
  if (!connection) throw new ProviderConfigurationError('Provider connection not found');
  const redirectUri = connection.config?.zohoRedirectUri ? String(connection.config.zohoRedirectUri) : requiredConfig('ZOHO_REDIRECT_URI');
  const token = await requestToken({
    grant_type: 'authorization_code',
    code: input.code,
    redirect_uri: redirectUri,
  });
  await storeProviderSecret(prisma, { connectionId: connection.id, kind: 'ACCESS_TOKEN', value: token.access_token, actorId: input.actorId });
  if (token.refresh_token) {
    await storeProviderSecret(prisma, { connectionId: connection.id, kind: 'OAUTH_REFRESH', value: token.refresh_token, actorId: input.actorId });
  }
  await prisma.orm.public.ProviderConnection.where({ id: connection.id }).update({
    status: 'CONNECTED', lastError: null, updatedAt: ts(),
    config: { ...(connection.config ?? {}), zohoScope: token.scope ?? null } as any,
  } as any).then(() => undefined, () => undefined);
  // Only non-secret metadata is returned to the API layer.
  return { scope: token.scope ?? null, expiresIn: token.expires_in ?? null, hasRefreshToken: Boolean(token.refresh_token) };
}

/** Refresh the access token from the encrypted refresh token. */
export async function refreshZohoAccessToken(prisma: Db, connectionId: string, actorId?: string | null): Promise<string> {
  const refreshToken = await readProviderSecret(prisma, connectionId, 'OAUTH_REFRESH');
  if (!refreshToken && getConfig('ZOHO_REFRESH_TOKEN')) {
    const fallback = getConfig('ZOHO_REFRESH_TOKEN');
    await storeProviderSecret(prisma, { connectionId, kind: 'OAUTH_REFRESH', value: fallback, actorId });
  }
  const tokenToUse = refreshToken || getConfig('ZOHO_REFRESH_TOKEN');
  if (!tokenToUse) throw new ProviderConfigurationError('Zoho refresh token is not configured for this connection');
  const token = await requestToken({ grant_type: 'refresh_token', refresh_token: tokenToUse });
  await storeProviderSecret(prisma, { connectionId, kind: 'ACCESS_TOKEN', value: token.access_token, actorId });
  if (token.refresh_token) {
    await storeProviderSecret(prisma, { connectionId, kind: 'OAUTH_REFRESH', value: token.refresh_token, actorId });
  }
  await prisma.orm.public.ProviderConnection.where({ id: connectionId }).update({ status: 'CONNECTED', lastError: null, updatedAt: ts() } as any).then(() => undefined, () => undefined);
  return token.access_token;
}

export async function getZohoAccessToken(prisma: Db, connectionId: string, actorId?: string | null): Promise<string> {
  const stored = await readProviderSecret(prisma, connectionId, 'ACCESS_TOKEN');
  if (stored) return stored;
  return refreshZohoAccessToken(prisma, connectionId, actorId);
}

async function resolveAccount(prisma: Db, input: { connectionId?: string; accountId?: string }) {
  const account = input.accountId
    ? await prisma.orm.public.CommunicationAccount.where({ id: input.accountId } as any).first().catch(() => null) as any
    : await prisma.orm.public.CommunicationAccount.where({ connectionId: input.connectionId } as any).first().catch(() => null) as any;
  if (!account) throw new ProviderConfigurationError('Zoho mail account not found');
  const connectionId = String(input.connectionId || account.connectionId);
  if (String(account.connectionId) !== connectionId) throw new ProviderConfigurationError('Zoho mail account does not belong to this connection');
  const connection = await prisma.orm.public.ProviderConnection.where({ id: connectionId } as any).first().catch(() => null) as any;
  if (!connection) throw new ProviderConfigurationError('Zoho provider connection not found');
  return { account, connection, connectionId };
}

function resolveMailUserId(account: any, connection: any): string {
  const id = account?.config?.mailboxType === 'SHARED_GROUP'
    ? (connection?.config?.zohoPrimaryAccountId || connection?.externalAccountId || getConfig('ZOHO_MAIL_USER_ID'))
    : (account?.externalId || connection?.externalAccountId || getConfig('ZOHO_MAIL_USER_ID'));
  if (!id) throw new ProviderConfigurationError('Zoho mail account id is not configured (ZOHO_MAIL_USER_ID)');
  return String(id);
}

function asAddressList(value: string | string[] | undefined): string[] {
  if (!value) return [];
  return (Array.isArray(value) ? value : [value]).map((v) => String(v).trim()).filter(Boolean);
}

/** Send a message through the official Zoho Mail API. */
export async function sendMail(prisma: Db, input: {
  connectionId?: string;
  accountId?: string;
  to: string | string[];
  cc?: string | string[];
  bcc?: string | string[];
  subject: string;
  body: string;
  html?: string;
  from?: string;
  actorId?: string | null;
  inReplyTo?: string;
}) {
  assertCapability('ZOHO_MAIL', 'respond');
  const to = asAddressList(input.to);
  if (!to.length) throw new ProviderConfigurationError('At least one recipient is required');
  const { account, connection, connectionId } = await resolveAccount(prisma, input);
  const mailUserId = resolveMailUserId(account, connection);
  const token = await getZohoAccessToken(prisma, connectionId, input.actorId);
  const payload: Record<string, unknown> = {
    fromAddress: input.from || account.address || getConfig('EMAIL_FROM') || getConfig('ZOHO_MAIL_DOMAIN'),
    toAddress: to.join(','),
    ccAddress: asAddressList(input.cc).join(','),
    bccAddress: asAddressList(input.bcc).join(','),
    subject: input.subject,
    content: input.html || `<p>${String(input.body).replace(/[<>]/g, (c) => (c === '<' ? '&lt;' : '&gt;')).replace(/\n/g, '<br/>')}</p>`,
    mailFormat: 'html',
  };
  if (input.inReplyTo) payload.inReplyTo = input.inReplyTo;
  const response = await fetch(`${apiBase()}/api/accounts/${encodeURIComponent(mailUserId)}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Zoho-oauthtoken ${token}` },
    body: JSON.stringify(payload),
  });
  const json: any = await response.json().catch(() => ({}));
  if (!response.ok) {
    await prisma.orm.public.CommunicationAccount.where({ id: account.id }).update({ lastError: `send failed (HTTP ${response.status})`, updatedAt: ts() } as any).then(() => undefined, () => undefined);
    throw sanitizedHttpError(response, 'Zoho Mail send failed');
  }
  await prisma.orm.public.CommunicationAccount.where({ id: account.id }).update({ lastSyncAt: ts(), lastError: null, updatedAt: ts() } as any).then(() => undefined, () => undefined);
  return { id: json?.data?.messageId ?? json?.messageId ?? null, status: json?.status ?? 'SUCCESS' };
}

type ZohoMessage = Record<string, any>;

async function zohoFetchJson(url: string, token: string): Promise<any> {
  const response = await fetch(url, { headers: { Authorization: `Zoho-oauthtoken ${token}`, Accept: 'application/json' } });
  if (!response.ok) throw sanitizedHttpError(response, 'Zoho Mail API request failed');
  return response.json().catch(() => ({}));
}

function rowsFrom(payload: any, ...keys: string[]): any[] {
  if (Array.isArray(payload?.data)) return payload.data;
  for (const key of keys) {
    const value = payload?.data?.[key] ?? payload?.[key];
    if (Array.isArray(value)) return value;
  }
  return [];
}

/**
 * Discover every personal mailbox authorized by the OAuth grant and, when an
 * organization id is configured, its shared mail groups. This materializes
 * provider IDs before sync/send so a successful OAuth callback is immediately
 * usable instead of leaving a CONNECTED connection with no account rows.
 */
export async function discoverZohoMailboxes(prisma: Db, connectionId: string, actorId?: string | null) {
  const connection = await prisma.orm.public.ProviderConnection.where({ id: connectionId } as any).first().catch(() => null) as any;
  if (!connection || connection.provider !== 'ZOHO_MAIL') throw new ProviderConfigurationError('Zoho Mail connection not found');
  const token = await getZohoAccessToken(prisma, connectionId, actorId);
  const accountsPayload = await zohoFetchJson(`${apiBase()}/api/accounts`, token);
  const mailboxRows = rowsFrom(accountsPayload, 'accounts');
  const discovered: any[] = [];

  for (const mailbox of mailboxRows) {
    const externalId = String(mailbox.accountId ?? mailbox.id ?? '');
    const address = String(mailbox.emailAddress ?? mailbox.email ?? mailbox.accountName ?? '');
    if (!externalId || !address) continue;
    const existing = await prisma.orm.public.CommunicationAccount
      .where({ connectionId, externalId } as any).first().catch(() => null) as any;
    const input = {
      name: String(mailbox.accountName ?? address), address, externalId,
      status: mailbox.accountStatus === false ? 'INACTIVE' : 'ACTIVE',
      config: { ...(existing?.config ?? {}), mailboxType: 'PERSONAL', zohoAccountId: externalId } as any,
      updatedAt: ts(),
    };
    const account = existing
      ? await prisma.orm.public.CommunicationAccount.where({ id: existing.id }).update(input as any)
      : await prisma.orm.public.CommunicationAccount.create({
          id: newId(), connectionId, channel: 'EMAIL', provider: 'ZOHO_MAIL',
          ...input, capabilities: { read: true, compose: true, sync: true } as any,
          createdById: actorId ?? connection.createdById ?? null, createdAt: ts(),
        } as any);
    discovered.push(account);
  }

  const organizationId = String(getConfig('ZOHO_ORGANIZATION_ID') || '').trim();
  let groups: any[] = [];
  let groupsUnavailable: string | null = organizationId ? null : 'ZOHO_ORGANIZATION_ID is not configured';
  if (organizationId) {
    try {
      const groupPayload = await zohoFetchJson(`${apiBase()}/api/organization/${encodeURIComponent(organizationId)}/groups`, token);
      groups = rowsFrom(groupPayload, 'groups');
      for (const group of groups) {
        const groupId = String(group.zgid ?? group.groupId ?? '');
        const address = String(group.emailId ?? group.emailAddress ?? '');
        const externalId = groupId || address;
        if (!externalId || !address) continue;
        const existing = await prisma.orm.public.CommunicationAccount
          .where({ connectionId, externalId } as any).first().catch(() => null) as any;
        const input = {
          name: String(group.name ?? address), address, externalId,
          status: 'ACTIVE',
          config: {
            ...(existing?.config ?? {}),
            mailboxType: 'SHARED_GROUP',
            mailboxIdentifier: address,
            groupId,
            mailboxId: String(group.mailboxId ?? group.groupAdminSettings?.mailboxId ?? ''),
            aliases: Array.isArray(group.aliasList) ? group.aliasList.map(String) : [],
            members: Array.isArray(group.mailGroupMemberList)
              ? group.mailGroupMemberList.map((member: any) => String(member.memberEmailId ?? '')).filter(Boolean)
              : [],
            streamsEnabled: Boolean(group.streamsEnabled),
          } as any,
          updatedAt: ts(),
        };
        const account = existing
          ? await prisma.orm.public.CommunicationAccount.where({ id: existing.id }).update(input as any)
          : await prisma.orm.public.CommunicationAccount.create({
              id: newId(), connectionId, channel: 'EMAIL', provider: 'ZOHO_MAIL',
              ...input, capabilities: { read: true, compose: true, sync: true, shared: true } as any,
              createdById: actorId ?? connection.createdById ?? null, createdAt: ts(),
            } as any);
        discovered.push(account);
      }
    } catch (error) {
      groupsUnavailable = error instanceof Error ? error.message : 'Zoho group discovery failed';
    }
  }

  await prisma.orm.public.ProviderConnection.where({ id: connectionId }).update({
    externalAccountId: (mailboxRows[0]?.accountId ?? mailboxRows[0]?.id)
      ? String(mailboxRows[0].accountId ?? mailboxRows[0].id)
      : connection.externalAccountId,
    config: {
      ...(connection.config ?? {}),
      ...((mailboxRows[0]?.accountId ?? mailboxRows[0]?.id)
        ? { zohoPrimaryAccountId: String(mailboxRows[0].accountId ?? mailboxRows[0].id) }
        : {}),
      zohoOrganizationId: organizationId || connection.config?.zohoOrganizationId || null,
    } as any,
    lastError: groupsUnavailable,
    updatedAt: ts(),
  } as any).then(() => undefined, () => undefined);
  return { accounts: discovered, personalMailboxes: mailboxRows.length, groups: groups.length, groupsUnavailable };
}

function normalizeZohoMessage(message: ZohoMessage) {
  const receivedAt = message.receivedTime || message.date || message.sentTime || null;
  const content = message.content;
  const body = typeof content === 'string'
    ? content
    : String(content?.textContent ?? content?.summary ?? content?.htmlContent ?? message.summary ?? '');
  return {
    providerMessageId: String(message.messageId ?? message.id ?? ''),
    threadId: String(message.threadId ?? message.conversationId ?? message.messageId ?? message.id ?? ''),
    subject: String(message.subject ?? '(no subject)'),
    from: String(message.fromAddress ?? message.senderAddress ?? ''),
    to: String(message.toAddress ?? ''),
    body,
    timestamp: receivedAt ? (tsMs(receivedAt) ? new Date(tsMs(receivedAt)).toISOString() : null) : null,
    folderId: message.folderId ? String(message.folderId) : null,
    hasAttachment: Boolean(message.hasAttachment || message.attachment?.length),
    attachments: Array.isArray(message.attachments) ? message.attachments : [],
  };
}

function readableEmailBody(value: string): string {
  return value
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li|tr|h[1-6])\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"').replace(/&#39;/gi, "'")
    .trim();
}

/**
 * Poll folders/messages and materialize the mailbox in the unified model.
 * Idempotent on provider message id, thread id and sync cursor.
 */
export async function syncMailbox(prisma: Db, connectionId: string, input: { accountId?: string; limit?: number; actorId?: string | null } = {}) {
  assertCapability('ZOHO_MAIL', 'sync_inbox');
  const { account, connection } = await resolveAccount(prisma, { connectionId, accountId: input.accountId });
  const token = await getZohoAccessToken(prisma, connectionId, input.actorId);
  const limit = Math.min(Math.max(Number(input.limit) || 50, 1), 200);

  if (account.config?.mailboxType === 'SHARED_GROUP') {
    const identifier = String(account.config?.mailboxIdentifier || account.address || account.externalId || '');
    if (!identifier) throw new ProviderConfigurationError('Zoho shared mailbox identifier is missing');
    const cursorRow = await prisma.orm.public.ExternalSyncCursor
      .where({ connectionId, resourceType: `zoho-shared:${account.externalId}` } as any).first().catch(() => null) as any;
    const params = new URLSearchParams({ start: '0', limit: String(limit), fields: 'messageId,title,fromAddress,toAddress,summary,content,sender,timestamps,threadId,hasAttachments,group' });
    if (cursorRow?.cursor) params.set('pageToken', String(cursorRow.cursor));
    const payload = await zohoFetchJson(`${apiBase()}/api/v2/sharedmailbox/${encodeURIComponent(identifier)}/messages/all?${params}`, token);
    const messages: any[] = rowsFrom(payload, 'messages');
    let synced = 0;
    for (const raw of messages) {
      let providerMessage = raw.message ?? raw;
      const id = String(providerMessage.messageId ?? raw.messageId ?? raw.id ?? '');
      if (!id) continue;
      // Shared-mailbox list responses are summaries. Fetch the message detail
      // so the unified inbox stores the actual body and attachment metadata.
      // Zoho's message ID is numeric; skip the detail call for malformed IDs
      // and preserve the summary instead of failing the entire sync batch.
      if (/^\d{1,19}$/.test(id)) {
        try {
          const detailPayload = await zohoFetchJson(
            `${apiBase()}/api/v2/sharedmailbox/${encodeURIComponent(identifier)}/messages/${encodeURIComponent(id)}?includeAttachments=true`,
            token,
          );
          const detail = detailPayload?.data?.message ?? detailPayload?.message ?? detailPayload?.data;
          if (detail && typeof detail === 'object') providerMessage = { ...providerMessage, ...detail };
        } catch {
          // Keep the listed message and continue; the next sync can retry.
        }
      }
      const subject = String(providerMessage.title ?? providerMessage.subject ?? raw.title ?? raw.content?.title ?? '(no subject)');
      const from = String(providerMessage.fromAddress ?? raw.fromAddress ?? raw.sender?.senderName ?? '');
      const content = providerMessage.content ?? raw.content;
      const body = typeof content === 'string'
        ? content
        : String(content?.textContent ?? content?.htmlContent ?? content?.summary ?? content?.htmlSummary ?? providerMessage.summary ?? raw.summary ?? '');
      const readableBody = readableEmailBody(body);
      const timestamp = providerMessage.timestamps?.createdAt ?? providerMessage.createdAt ?? providerMessage.displayDate ?? raw.timestamps?.createdAt ?? raw.createdAt ?? null;
      const threadId = String(providerMessage.conversationThreadId ?? providerMessage.threadId ?? raw.threadId ?? id);
      const conversation = await upsertConversation(prisma, {
        accountId: account.id, channel: 'EMAIL', externalThreadId: `email:group:${threadId}`,
        subject, sentAt: timestamp, preview: readableBody.slice(0, 200),
      });
      const { created } = await upsertMessage(prisma, {
        conversationId: conversation.id, providerMessageId: id, direction: 'INBOUND',
        senderType: 'CONTACT', senderAddress: from, bodyText: readableBody,
        bodyRich: { type: 'zoho_shared_mailbox', raw: providerMessage, attachments: providerMessage.attachments ?? raw.attachments ?? [] } as any,
        deliveryStatus: 'RECEIVED', sentAt: timestamp, receivedAt: timestamp,
        metadata: { groupId: account.config?.groupId, mailboxIdentifier: identifier, to: providerMessage.toAddress ?? raw.toAddress } as any,
      });
      if (created) synced += 1;
    }
    const nextPageToken = payload?.data?.nextPageToken ?? payload?.nextPageToken ?? null;
    const now = ts();
    if (cursorRow) {
      await prisma.orm.public.ExternalSyncCursor.where({ id: cursorRow.id }).update({
        cursor: nextPageToken ? String(nextPageToken) : null, lastSuccessAt: now, lastError: null, updatedAt: now,
      } as any).then(() => undefined, () => undefined);
    } else {
      await prisma.orm.public.ExternalSyncCursor.create({
        id: newId(), connectionId, resourceType: `zoho-shared:${account.externalId}`,
        cursor: nextPageToken ? String(nextPageToken) : null, lastSuccessAt: now,
        lastError: null, metadata: { accountId: account.id } as any, createdAt: now, updatedAt: now,
      } as any).then(() => undefined, () => undefined);
    }
    await prisma.orm.public.CommunicationAccount.where({ id: account.id }).update({ lastSyncAt: now, lastError: null, updatedAt: now } as any).then(() => undefined, () => undefined);
    return { folders: 1, messages: synced, hasMore: Boolean(nextPageToken), accountId: account.id };
  }

  const mailUserId = resolveMailUserId(account, connection);

  let folders: any[] = [];
  try {
    const folderJson = await zohoFetchJson(`${apiBase()}/api/accounts/${encodeURIComponent(mailUserId)}/folders`, token);
    folders = rowsFrom(folderJson, 'folders');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'folder fetch failed';
    await prisma.orm.public.CommunicationAccount.where({ id: account.id }).update({ lastError: message, updatedAt: ts() } as any).then(() => undefined, () => undefined);
    throw err;
  }

  let synced = 0;
  for (const folder of folders) {
    const folderId = String(folder.folderId ?? folder.id ?? '');
    if (!folderId) continue;
    await prisma.orm.public.EmailFolder.create({
      id: newId(), accountId: account.id, name: String(folder.folderName ?? folder.name ?? folderId),
      externalId: folderId, unreadCount: Number(folder.unreadCount ?? 0), createdAt: ts(), updatedAt: ts(),
    } as any).catch(async () => {
      const existing = await prisma.orm.public.EmailFolder.where({ accountId: account.id, name: String(folder.folderName ?? folder.name ?? folderId) } as any).first().catch(() => null) as any;
      if (existing) {
        await prisma.orm.public.EmailFolder.where({ id: existing.id }).update({
          externalId: folderId, unreadCount: Number(folder.unreadCount ?? 0), updatedAt: ts(),
        } as any).then(() => undefined, () => undefined);
      }
    });

    const resourceType = `zoho-mail:${account.externalId}:${folderId}`;
    const cursorRow = await prisma.orm.public.ExternalSyncCursor
      .where({ connectionId, resourceType } as any).first().catch(() => null) as any;
    try {
      const backfillStart = Number(cursorRow?.metadata?.backfillStart ?? 0);
      const url = `${apiBase()}/api/accounts/${encodeURIComponent(mailUserId)}/messages/folders/${encodeURIComponent(folderId)}/view?start=${backfillStart}&limit=${limit}`;
      const json = await zohoFetchJson(url, token);
      const messages: ZohoMessage[] = rowsFrom(json, 'messages');
      let newestCursor = cursorRow?.cursor ?? null;

      for (const raw of messages) {
        const message = normalizeZohoMessage(raw);
        if (!message.providerMessageId) continue;
        let fullBody = message.body;
        try {
          const contentPayload = await zohoFetchJson(
            `${apiBase()}/api/accounts/${encodeURIComponent(mailUserId)}/folders/${encodeURIComponent(folderId)}/messages/${encodeURIComponent(message.providerMessageId)}/content`,
            token,
          );
          const content = contentPayload?.data?.content ?? contentPayload?.content ?? contentPayload?.data;
          if (typeof content === 'string') fullBody = content;
          else if (content && typeof content === 'object') fullBody = String(content.textContent ?? content.summary ?? content.htmlContent ?? content.content ?? fullBody);
        } catch {
          // Keep the list summary when this provider account cannot expose full content.
        }
        fullBody = readableEmailBody(fullBody);
        const conversation = await upsertConversation(prisma, {
          accountId: account.id,
          channel: 'EMAIL',
          externalThreadId: `email:${message.threadId}`,
          subject: message.subject,
          sentAt: message.timestamp,
          preview: fullBody.replace(/<[^>]*>/g, ' ').slice(0, 200),
        });
        const emailThread = await prisma.orm.public.EmailThread
          .where({ accountId: account.id, externalThreadId: message.threadId } as any).first().catch(() => null) as any;
        if (!emailThread) {
          await prisma.orm.public.EmailThread.create({
            id: newId(), accountId: account.id, externalThreadId: message.threadId,
            subject: message.subject, lastMessageAt: message.timestamp ? ts(message.timestamp) : ts(), createdAt: ts(),
          } as any).then(() => undefined, () => undefined);
        } else {
          await prisma.orm.public.EmailThread.where({ id: emailThread.id }).update({
            lastMessageAt: message.timestamp ? ts(message.timestamp) : ts(),
          } as any).then(() => undefined, () => undefined);
        }
        const { message: stored, created } = await upsertMessage(prisma, {
          conversationId: conversation.id,
          providerMessageId: message.providerMessageId,
          direction: 'INBOUND',
          senderType: 'CONTACT',
          senderAddress: message.from,
          bodyText: fullBody,
          bodyRich: { type: 'email', raw, content: fullBody, attachments: message.attachments } as any,
          deliveryStatus: 'RECEIVED',
          sentAt: message.timestamp,
          receivedAt: message.timestamp,
          metadata: { folderId, to: message.to, threadId: message.threadId } as any,
        });
        if (created) {
          for (const attachment of message.attachments) {
            await prisma.orm.public.EmailAttachment.create({
              id: newId(), messageId: stored.id,
              filename: String(attachment.name ?? attachment.fileName ?? 'attachment'),
              mimeType: attachment.mimeType ? String(attachment.mimeType) : null,
              size: Number(attachment.size ?? 0),
              storageKey: attachment.attachmentId ? String(attachment.attachmentId) : null,
              createdAt: ts(),
            } as any).then(() => undefined, () => undefined);
          }
          synced += 1;
        }
        if (!newestCursor || (message.timestamp && tsMs(message.timestamp) > tsMs(newestCursor))) {
          newestCursor = message.timestamp || message.providerMessageId;
        }
      }
      const now = ts();
      const hasMore = messages.length >= limit;
      const nextBackfillStart = hasMore ? backfillStart + messages.length : 0;
      const metadata = { ...(cursorRow?.metadata ?? {}), accountId: account.id, backfillStart: nextBackfillStart, backfillComplete: !hasMore };
      if (cursorRow) {
        await prisma.orm.public.ExternalSyncCursor.where({ id: cursorRow.id }).update({
          cursor: newestCursor, metadata: metadata as any, lastSuccessAt: now, lastError: null, updatedAt: now,
        } as any).then(() => undefined, () => undefined);
      } else {
        await prisma.orm.public.ExternalSyncCursor.create({
          id: newId(), connectionId, resourceType, cursor: newestCursor,
          lastSuccessAt: now, lastError: null, metadata: metadata as any,
          createdAt: now, updatedAt: now,
        } as any).then(() => undefined, () => undefined);
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'message sync failed';
      await prisma.orm.public.ExternalSyncCursor.where({ connectionId, resourceType }).updateAll({ lastError: message, updatedAt: ts() } as any).then(() => undefined, () => undefined);
      await prisma.orm.public.CommunicationAccount.where({ id: account.id }).update({ lastError: message, updatedAt: ts() } as any).then(() => undefined, () => undefined);
      throw err;
    }
  }

  await prisma.orm.public.ProviderConnection.where({ id: connectionId }).update({
    lastSyncAt: ts(), lastError: null, status: 'CONNECTED', updatedAt: ts(),
  } as any).then(() => undefined, () => undefined);
  await prisma.orm.public.CommunicationAccount.where({ id: account.id }).update({
    lastSyncAt: ts(), lastError: null, updatedAt: ts(),
  } as any).then(() => undefined, () => undefined);
  const cursors = await prisma.orm.public.ExternalSyncCursor.where({ connectionId } as any).all().then((rows: any[]) => rows, () => [] as any[]) as any[];
  const hasMore = cursors.some((cursor) => String(cursor.resourceType).startsWith(`zoho-mail:${account.externalId}:`) && Number(cursor.metadata?.backfillStart ?? 0) > 0);
  return { folders: folders.length, messages: synced, hasMore, accountId: account.id };
}

/** Convenience used by the webhook processor for email-shaped events. */
export async function ingestZohoMessageEvent(prisma: Db, accountId: string, raw: ZohoMessage) {
  const message = normalizeZohoMessage(raw);
  const account = await prisma.orm.public.CommunicationAccount.where({ id: accountId } as any).first().catch(() => null) as any;
  return ingestInboundMessage(prisma, {
    accountId, channel: 'EMAIL', externalThreadId: `email:${message.threadId}`,
    providerMessageId: message.providerMessageId, sentAt: message.timestamp, subject: message.subject,
    bodyText: message.body, senderAddress: message.from,
    contact: message.from ? { identity: { channel: 'EMAIL', value: message.from } } : undefined,
  }).then((result) => ({ ...result, account }));
}
