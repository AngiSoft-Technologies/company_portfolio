-- Preserve provider messages already stored in the old communications workspace.
-- The source rows remain intact during the cutover; inserts are deterministic and idempotent.

-- Zoho mailbox identity, folders, threads, and messages.
INSERT INTO communications_zoho."ZohoMailbox"
  (id, "connectionId", "externalAccountId", "emailAddress", "displayName", "mailboxType", protocol, status, "createdAt", "updatedAt")
SELECT 'legacy-zoho-' || a.id, a."connectionId", COALESCE(NULLIF(a."externalId", ''), a.id),
       COALESCE(NULLIF(a.address, ''), a.name || '@unknown.invalid'), a.name, 'MAILBOX', 'ZOHO_MAIL',
       COALESCE(a.status, 'ACTIVE'), a."createdAt", a."updatedAt"
  FROM communications."CommunicationAccount" a
 WHERE upper(a.provider) IN ('ZOHO_MAIL', 'ZOHO') OR upper(a.channel) IN ('ZOHO_MAIL', 'EMAIL')
ON CONFLICT (id) DO NOTHING;

INSERT INTO communications_zoho."ZohoMailboxFolder"
  (id, "mailboxId", "externalId", name, "unreadCount", "createdAt", "updatedAt")
SELECT 'legacy-zoho-folder-' || f.id, 'legacy-zoho-' || f."accountId",
       COALESCE(NULLIF(f."externalId", ''), f.id), f.name, f."unreadCount", f."createdAt", f."updatedAt"
  FROM communications_zoho."EmailFolder" f
  JOIN communications."CommunicationAccount" a ON a.id = f."accountId"
 WHERE upper(a.provider) IN ('ZOHO_MAIL', 'ZOHO') OR upper(a.channel) IN ('ZOHO_MAIL', 'EMAIL')
ON CONFLICT (id) DO NOTHING;

INSERT INTO communications_zoho."ZohoMailboxThread"
  (id, "mailboxId", "externalThreadId", subject, "lastMessageAt", "createdAt", "updatedAt")
SELECT 'legacy-zoho-thread-' || t.id, 'legacy-zoho-' || t."accountId", t."externalThreadId",
       t.subject, t."lastMessageAt", t."createdAt", t."createdAt"
  FROM communications_zoho."EmailThread" t
  JOIN communications."CommunicationAccount" a ON a.id = t."accountId"
 WHERE upper(a.provider) IN ('ZOHO_MAIL', 'ZOHO') OR upper(a.channel) IN ('ZOHO_MAIL', 'EMAIL')
ON CONFLICT (id) DO NOTHING;

INSERT INTO communications_zoho."ZohoMessage"
  (id, "mailboxId", "externalMessageId", "externalThreadId", "folderId", "fromAddress", subject,
   "bodyText", "bodyHtml", snippet, "hasAttachments", "rawHeaders", "syncStatus", "sentAt", "receivedAt", "createdAt", "updatedAt")
SELECT 'legacy-zoho-message-' || m.id, 'legacy-zoho-' || c."accountId",
       COALESCE(NULLIF(m."providerMessageId", ''), 'legacy:' || m.id), c."externalThreadId",
       (SELECT 'legacy-zoho-folder-' || f.id FROM communications_zoho."EmailFolder" f
         WHERE f."accountId" = c."accountId" ORDER BY f."createdAt" LIMIT 1),
       m."senderAddress", c.subject, m."bodyText", NULL,
       left(COALESCE(m."bodyText", ''), 240),
       CASE WHEN jsonb_typeof(COALESCE(m.attachments, '[]'::jsonb)) = 'array'
            THEN jsonb_array_length(COALESCE(m.attachments, '[]'::jsonb)) > 0 ELSE FALSE END,
       m.metadata, 'SYNCED', m."sentAt", m."receivedAt", m."createdAt", m."createdAt"
  FROM communications."ConversationMessage" m
  JOIN communications."Conversation" c ON c.id = m."conversationId"
  JOIN communications."CommunicationAccount" a ON a.id = c."accountId"
 WHERE upper(a.provider) IN ('ZOHO_MAIL', 'ZOHO') OR upper(a.channel) IN ('ZOHO_MAIL', 'EMAIL')
ON CONFLICT (id) DO NOTHING;

-- WhatsApp business account, sending phone, and individual messages.
INSERT INTO communications_whatsapp."WhatsAppBusinessAccount"
  (id, "connectionId", "externalAccountId", "displayName", status, "createdAt", "updatedAt")
SELECT 'legacy-wa-business-' || a.id, a."connectionId",
       COALESCE(NULLIF(pc."externalAccountId", ''), NULLIF(pc.config->>'whatsappBusinessAccountId', ''), 'legacy:' || a."connectionId"),
       a.name, a.status, a."createdAt", a."updatedAt"
  FROM communications."CommunicationAccount" a
  LEFT JOIN system."ProviderConnection" pc ON pc.id = a."connectionId"
 WHERE upper(a.provider) IN ('WHATSAPP_META', 'WHATSAPP') OR upper(a.channel) = 'WHATSAPP'
ON CONFLICT (id) DO NOTHING;

INSERT INTO communications_whatsapp."WhatsAppPhoneNumber"
  (id, "businessAccountId", "externalPhoneId", "displayPhoneNumber", "verifiedName", status, "createdAt", "updatedAt")
SELECT 'legacy-wa-phone-' || a.id, 'legacy-wa-business-' || a.id,
       COALESCE(NULLIF(a."externalId", ''), 'legacy-phone:' || a.id),
       COALESCE(NULLIF(a.address, ''), COALESCE(NULLIF(a."externalId", ''), 'legacy-phone:' || a.id)),
       a.name, a.status, a."createdAt", a."updatedAt"
  FROM communications."CommunicationAccount" a
 WHERE upper(a.provider) IN ('WHATSAPP_META', 'WHATSAPP') OR upper(a.channel) = 'WHATSAPP'
ON CONFLICT (id) DO NOTHING;

INSERT INTO communications_whatsapp."WhatsAppMessage"
  (id, "phoneNumberId", "externalMessageId", direction, recipient, "messageType", "textBody", status,
   "templateRevisionId", "sentAt", "createdById", "createdAt", "updatedAt")
SELECT 'legacy-wa-message-' || m.id, 'legacy-wa-phone-' || c."accountId",
       COALESCE(NULLIF(m."providerMessageId", ''), 'legacy:' || m.id),
       CASE WHEN upper(m.direction) = 'OUTBOUND' THEN 'OUTBOUND' ELSE 'INBOUND' END,
       COALESCE(NULLIF(m."senderAddress", ''), a.address, 'unknown'), 'TEXT', m."bodyText",
       COALESCE(m."deliveryStatus", 'RECEIVED'), NULL, m."sentAt", m."senderId", m."createdAt", m."createdAt"
  FROM communications."ConversationMessage" m
  JOIN communications."Conversation" c ON c.id = m."conversationId"
  JOIN communications."CommunicationAccount" a ON a.id = c."accountId"
 WHERE upper(a.provider) IN ('WHATSAPP_META', 'WHATSAPP') OR upper(a.channel) = 'WHATSAPP'
ON CONFLICT (id) DO NOTHING;

-- Facebook and Instagram accounts/messages remain in the Meta workspace.
INSERT INTO communications_meta."MetaFacebookPage"
  (id, "connectionId", "externalPageId", name, status, "createdAt", "updatedAt")
SELECT 'legacy-meta-page-' || a.id, a."connectionId", COALESCE(NULLIF(a."externalId", ''), 'legacy-page:' || a.id),
       a.name, a.status, a."createdAt", a."updatedAt"
  FROM communications."CommunicationAccount" a
 WHERE upper(a.provider) = 'META_FACEBOOK' OR upper(a.channel) = 'META_FACEBOOK'
ON CONFLICT (id) DO NOTHING;

INSERT INTO communications_meta."MetaInstagramAccount"
  (id, "connectionId", "externalAccountId", username, name, status, "createdAt", "updatedAt")
SELECT 'legacy-meta-ig-' || a.id, a."connectionId", COALESCE(NULLIF(a."externalId", ''), 'legacy-ig:' || a.id),
       COALESCE(NULLIF(a.address, ''), a.name), a.name, a.status, a."createdAt", a."updatedAt"
  FROM communications."CommunicationAccount" a
 WHERE upper(a.provider) = 'META_INSTAGRAM' OR upper(a.channel) = 'META_INSTAGRAM'
ON CONFLICT (id) DO NOTHING;

INSERT INTO communications_meta."MetaDirectMessage"
  (id, "connectionId", network, "accountId", "externalMessageId", "recipientId", direction,
   "textBody", status, "sentAt", "createdAt")
SELECT 'legacy-meta-message-' || m.id, a."connectionId",
       CASE WHEN upper(a.provider) = 'META_INSTAGRAM' OR upper(a.channel) = 'META_INSTAGRAM' THEN 'META_INSTAGRAM' ELSE 'META_FACEBOOK' END,
       CASE WHEN upper(a.provider) = 'META_INSTAGRAM' OR upper(a.channel) = 'META_INSTAGRAM' THEN 'legacy-meta-ig-' || a.id ELSE 'legacy-meta-page-' || a.id END,
       COALESCE(NULLIF(m."providerMessageId", ''), 'legacy:' || m.id),
       COALESCE(NULLIF(m."senderAddress", ''), 'unknown'),
       CASE WHEN upper(m.direction) = 'OUTBOUND' THEN 'OUTBOUND' ELSE 'INBOUND' END,
       m."bodyText", COALESCE(m."deliveryStatus", 'RECEIVED'), m."sentAt", m."createdAt"
  FROM communications."ConversationMessage" m
  JOIN communications."Conversation" c ON c.id = m."conversationId"
  JOIN communications."CommunicationAccount" a ON a.id = c."accountId"
 WHERE upper(a.provider) IN ('META_FACEBOOK', 'META_INSTAGRAM') OR upper(a.channel) IN ('META_FACEBOOK', 'META_INSTAGRAM')
ON CONFLICT (id) DO NOTHING;

-- Telegram account/chat/message records are materialized independently.
INSERT INTO communications_telegram."TelegramBot"
  (id, "connectionId", "externalBotId", username, "displayName", status, "createdAt", "updatedAt")
SELECT 'legacy-tg-bot-' || a.id, a."connectionId", COALESCE(NULLIF(a."externalId", ''), 'legacy-bot:' || a.id),
       NULL, a.name, a.status, a."createdAt", a."updatedAt"
  FROM communications."CommunicationAccount" a
 WHERE upper(a.provider) = 'TELEGRAM' OR upper(a.channel) = 'TELEGRAM'
ON CONFLICT (id) DO NOTHING;

INSERT INTO communications_telegram."TelegramChat"
  (id, "botId", "externalChatId", "chatType", title, username, "createdAt", "updatedAt")
SELECT 'legacy-tg-chat-' || c.id, 'legacy-tg-bot-' || c."accountId",
       COALESCE(NULLIF(c."externalThreadId", ''), 'legacy-chat:' || c.id), 'UNKNOWN', c.subject, NULL,
       c."createdAt", c."updatedAt"
  FROM communications."Conversation" c
  JOIN communications."CommunicationAccount" a ON a.id = c."accountId"
 WHERE upper(a.provider) = 'TELEGRAM' OR upper(a.channel) = 'TELEGRAM'
ON CONFLICT (id) DO NOTHING;

INSERT INTO communications_telegram."TelegramMessage"
  (id, "botId", "chatId", "externalMessageId", direction, "textBody", "sentAt", "createdAt")
SELECT 'legacy-tg-message-' || m.id, 'legacy-tg-bot-' || c."accountId", 'legacy-tg-chat-' || c.id,
       COALESCE(NULLIF(m."providerMessageId", ''), 'legacy:' || m.id),
       CASE WHEN upper(m.direction) = 'OUTBOUND' THEN 'OUTBOUND' ELSE 'INBOUND' END,
       m."bodyText", m."sentAt", m."createdAt"
  FROM communications."ConversationMessage" m
  JOIN communications."Conversation" c ON c.id = m."conversationId"
  JOIN communications."CommunicationAccount" a ON a.id = c."accountId"
 WHERE upper(a.provider) = 'TELEGRAM' OR upper(a.channel) = 'TELEGRAM'
ON CONFLICT (id) DO NOTHING;

-- Copy historical signed provider events to each provider's native receipt table.
INSERT INTO communications_whatsapp."WhatsAppWebhookReceipt"
  (id, "dedupeKey", "eventType", "signatureValid", payload, status, attempts, error, "receivedAt", "processedAt")
SELECT 'legacy-wa-receipt-' || event.id, event."dedupeKey", event."eventType", event."signatureValid",
       event.payload, event.status, 0, event.error, event."createdAt", event."processedAt"
  FROM system."ProviderEvent" event
 WHERE event.domain = 'COMMUNICATIONS' AND event.provider = 'WHATSAPP_META' AND event.payload IS NOT NULL
ON CONFLICT ("dedupeKey") DO NOTHING;

INSERT INTO communications_meta."MetaWebhookReceipt"
  (id, "dedupeKey", "objectType", "eventType", "signatureValid", payload, status, "receivedAt", "processedAt")
SELECT 'legacy-meta-receipt-' || event.id, event."dedupeKey",
       COALESCE(event.payload->>'object', 'unknown'), event."eventType", event."signatureValid",
       event.payload, event.status, event."createdAt", event."processedAt"
  FROM system."ProviderEvent" event
 WHERE event.domain = 'COMMUNICATIONS' AND event.provider IN ('META_FACEBOOK', 'META_INSTAGRAM') AND event.payload IS NOT NULL
ON CONFLICT ("dedupeKey") DO NOTHING;

INSERT INTO communications_telegram."TelegramUpdateReceipt"
  (id, "botId", "externalUpdateId", payload, status, "receivedAt", "processedAt")
SELECT 'legacy-tg-receipt-' || event.id, 'legacy-tg-bot-' || account.id,
       COALESCE(NULLIF(event.payload->>'update_id', ''), event."externalEventId", event.id),
       event.payload, event.status, event."createdAt", event."processedAt"
  FROM system."ProviderEvent" event
  JOIN communications."CommunicationAccount" account ON account."connectionId" = event."connectionId"
 WHERE event.domain = 'COMMUNICATIONS' AND event.provider = 'TELEGRAM' AND event.payload IS NOT NULL
ON CONFLICT ("botId", "externalUpdateId") DO NOTHING;

INSERT INTO finance_paypal."PayPalWebhookReceipt"
  (id, "eventId", "eventType", "transmissionId", "signatureValid", "dedupeKey", payload, status, attempts, error, "receivedAt", "processedAt")
SELECT 'legacy-paypal-receipt-' || event.id,
       COALESCE(NULLIF(event."externalEventId", ''), event.id),
       COALESCE(NULLIF(event.payload->>'event_type', ''), event."eventType"),
       NULL, event."signatureValid", event."dedupeKey", event.payload, event.status, 0, event.error,
       event."createdAt", event."processedAt"
  FROM system."ProviderEvent" event
 WHERE event.domain = 'FINANCE' AND event.provider = 'PAYPAL' AND event.payload IS NOT NULL
ON CONFLICT ("dedupeKey") DO NOTHING;

INSERT INTO finance_payhero."PayHeroCallback"
  (id, "externalEventId", "eventType", "dedupeKey", "signatureValid", payload, status, attempts, error, "receivedAt", "processedAt")
SELECT 'legacy-payhero-receipt-' || event.id, event."externalEventId", event."eventType", event."dedupeKey",
       event."signatureValid", event.payload, event.status, 0, event.error, event."createdAt", event."processedAt"
  FROM system."ProviderEvent" event
 WHERE event.domain = 'FINANCE' AND event.provider = 'PAYHERO' AND event.payload IS NOT NULL
ON CONFLICT ("dedupeKey") DO NOTHING;

INSERT INTO finance_daraja."DarajaCallback"
  (id, "callbackType", "externalEventId", "dedupeKey", "signatureValid", payload, status, attempts, error, "receivedAt", "processedAt")
SELECT 'legacy-daraja-receipt-' || event.id, event."eventType", event."externalEventId", event."dedupeKey",
       event."signatureValid", event.payload, event.status, 0, event.error, event."createdAt", event."processedAt"
  FROM system."ProviderEvent" event
 WHERE event.domain = 'FINANCE' AND event.provider = 'MPESA' AND event.payload IS NOT NULL
ON CONFLICT ("dedupeKey") DO NOTHING;
