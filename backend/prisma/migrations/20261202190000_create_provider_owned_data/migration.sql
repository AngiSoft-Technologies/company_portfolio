-- Provider-owned normalized persistence and document/job foundations.
-- Generated from contract.prisma storage metadata; additive only.
BEGIN;
CREATE SCHEMA IF NOT EXISTS "communications_zoho";
CREATE SCHEMA IF NOT EXISTS "communications_whatsapp";
CREATE SCHEMA IF NOT EXISTS "communications_meta";
CREATE SCHEMA IF NOT EXISTS "communications_telegram";
CREATE SCHEMA IF NOT EXISTS "storage";
CREATE SCHEMA IF NOT EXISTS "documents";
CREATE SCHEMA IF NOT EXISTS "system";
CREATE SCHEMA IF NOT EXISTS "finance_paypal";
CREATE SCHEMA IF NOT EXISTS "finance_payhero";
CREATE SCHEMA IF NOT EXISTS "finance_daraja";
CREATE TABLE IF NOT EXISTS "communications_zoho"."ZohoMailbox" (
  "connectionId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "displayName" TEXT,
  "emailAddress" TEXT NOT NULL,
  "externalAccountId" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "lastSyncedAt" TIMESTAMP(3),
  "mailboxType" TEXT NOT NULL,
  "protocol" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ZohoMailbox_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ZohoMailbox_connection_account_key" ON "communications_zoho"."ZohoMailbox" ("connectionId", "externalAccountId");
CREATE INDEX IF NOT EXISTS "ZohoMailbox_email_idx" ON "communications_zoho"."ZohoMailbox" ("emailAddress");
CREATE INDEX IF NOT EXISTS "ZohoMailbox_type_status_idx" ON "communications_zoho"."ZohoMailbox" ("mailboxType", "status");
CREATE TABLE IF NOT EXISTS "communications_zoho"."ZohoMailboxFolder" (
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "externalId" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "mailboxId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "unreadCount" INT4 NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ZohoMailboxFolder_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ZohoMailboxFolder_mailbox_external_key" ON "communications_zoho"."ZohoMailboxFolder" ("mailboxId", "externalId");
CREATE TABLE IF NOT EXISTS "communications_zoho"."ZohoMailboxThread" (
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "externalThreadId" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "lastMessageAt" TIMESTAMP(3),
  "mailboxId" TEXT NOT NULL,
  "subject" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ZohoMailboxThread_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ZohoMailboxThread_mailbox_external_key" ON "communications_zoho"."ZohoMailboxThread" ("mailboxId", "externalThreadId");
CREATE TABLE IF NOT EXISTS "communications_zoho"."ZohoMessage" (
  "bodyHtml" TEXT,
  "bodyText" TEXT,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "externalMessageId" TEXT NOT NULL,
  "externalThreadId" TEXT,
  "folderId" TEXT,
  "fromAddress" TEXT,
  "hasAttachments" BOOL NOT NULL,
  "id" TEXT NOT NULL,
  "mailboxId" TEXT NOT NULL,
  "rawHeaders" JSONB,
  "readAt" TIMESTAMP(3),
  "receivedAt" TIMESTAMP(3),
  "sentAt" TIMESTAMP(3),
  "snippet" TEXT,
  "subject" TEXT,
  "syncStatus" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ZohoMessage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ZohoMessage_mailbox_message_key" ON "communications_zoho"."ZohoMessage" ("mailboxId", "externalMessageId");
CREATE INDEX IF NOT EXISTS "ZohoMessage_mailbox_received_idx" ON "communications_zoho"."ZohoMessage" ("mailboxId", "receivedAt");
CREATE INDEX IF NOT EXISTS "ZohoMessage_thread_idx" ON "communications_zoho"."ZohoMessage" ("externalThreadId");
CREATE TABLE IF NOT EXISTS "communications_zoho"."ZohoRecipient" (
  "address" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "displayName" TEXT,
  "id" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "recipientType" TEXT NOT NULL,
  CONSTRAINT "ZohoRecipient_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ZohoRecipient_address_idx" ON "communications_zoho"."ZohoRecipient" ("address");
CREATE UNIQUE INDEX IF NOT EXISTS "ZohoRecipient_message_address_type_key" ON "communications_zoho"."ZohoRecipient" ("messageId", "address", "recipientType");
CREATE TABLE IF NOT EXISTS "communications_whatsapp"."WhatsAppBusinessAccount" (
  "connectionId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "displayName" TEXT,
  "externalAccountId" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppBusinessAccount_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "WhatsAppBusinessAccount_external_key" ON "communications_whatsapp"."WhatsAppBusinessAccount" ("connectionId", "externalAccountId");
CREATE TABLE IF NOT EXISTS "communications_whatsapp"."WhatsAppPhoneNumber" (
  "businessAccountId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "displayPhoneNumber" TEXT NOT NULL,
  "externalPhoneId" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "qualityRating" TEXT,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "verifiedName" TEXT,
  CONSTRAINT "WhatsAppPhoneNumber_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "WhatsAppPhoneNumber_external_key" ON "communications_whatsapp"."WhatsAppPhoneNumber" ("businessAccountId", "externalPhoneId");
CREATE TABLE IF NOT EXISTS "communications_whatsapp"."WhatsAppTemplate" (
  "approvalStatus" TEXT NOT NULL,
  "businessAccountId" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "currentRevision" INT4 NOT NULL,
  "externalTemplateId" TEXT,
  "id" TEXT NOT NULL,
  "language" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppTemplate_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "WhatsAppTemplate_approval_idx" ON "communications_whatsapp"."WhatsAppTemplate" ("approvalStatus");
CREATE UNIQUE INDEX IF NOT EXISTS "WhatsAppTemplate_name_language_key" ON "communications_whatsapp"."WhatsAppTemplate" ("businessAccountId", "name", "language");
CREATE TABLE IF NOT EXISTS "communications_whatsapp"."WhatsAppTemplateRevision" (
  "body" TEXT NOT NULL,
  "components" JSONB,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "createdById" TEXT,
  "id" TEXT NOT NULL,
  "revision" INT4 NOT NULL,
  "templateId" TEXT NOT NULL,
  CONSTRAINT "WhatsAppTemplateRevision_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "WhatsAppTemplateRevision_template_revision_key" ON "communications_whatsapp"."WhatsAppTemplateRevision" ("templateId", "revision");
CREATE TABLE IF NOT EXISTS "communications_whatsapp"."WhatsAppMessage" (
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "createdById" TEXT,
  "direction" TEXT NOT NULL,
  "errorCode" TEXT,
  "externalMessageId" TEXT,
  "id" TEXT NOT NULL,
  "messageType" TEXT NOT NULL,
  "phoneNumberId" TEXT NOT NULL,
  "recipient" TEXT NOT NULL,
  "sentAt" TIMESTAMP(3),
  "status" TEXT NOT NULL,
  "templateRevisionId" TEXT,
  "textBody" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppMessage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "WhatsAppMessage_external_key" ON "communications_whatsapp"."WhatsAppMessage" ("phoneNumberId", "externalMessageId");
CREATE INDEX IF NOT EXISTS "WhatsAppMessage_recipient_created_idx" ON "communications_whatsapp"."WhatsAppMessage" ("recipient", "createdAt");
CREATE INDEX IF NOT EXISTS "WhatsAppMessage_status_created_idx" ON "communications_whatsapp"."WhatsAppMessage" ("status", "createdAt");
CREATE TABLE IF NOT EXISTS "communications_whatsapp"."WhatsAppDeliveryReceipt" (
  "errorCode" TEXT,
  "externalEventId" TEXT,
  "id" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "providerTimestamp" TIMESTAMP(3),
  "receivedAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "status" TEXT NOT NULL,
  CONSTRAINT "WhatsAppDeliveryReceipt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "WhatsAppDeliveryReceipt_received_idx" ON "communications_whatsapp"."WhatsAppDeliveryReceipt" ("receivedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "WhatsAppDeliveryReceipt_state_key" ON "communications_whatsapp"."WhatsAppDeliveryReceipt" ("messageId", "status", "providerTimestamp");
CREATE TABLE IF NOT EXISTS "communications_whatsapp"."WhatsAppWebhookReceipt" (
  "attempts" INT4 NOT NULL,
  "dedupeKey" TEXT NOT NULL,
  "error" TEXT,
  "eventType" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "processedAt" TIMESTAMP(3),
  "receivedAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "signatureValid" BOOL NOT NULL,
  "status" TEXT NOT NULL,
  CONSTRAINT "WhatsAppWebhookReceipt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "WhatsAppWebhookReceipt_status_idx" ON "communications_whatsapp"."WhatsAppWebhookReceipt" ("status", "receivedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "WhatsAppWebhookReceipt_dedupe_key" ON "communications_whatsapp"."WhatsAppWebhookReceipt" ("dedupeKey");
CREATE TABLE IF NOT EXISTS "communications_meta"."MetaFacebookPage" (
  "category" TEXT,
  "connectionId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "externalPageId" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MetaFacebookPage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "MetaFacebookPage_external_key" ON "communications_meta"."MetaFacebookPage" ("connectionId", "externalPageId");
CREATE TABLE IF NOT EXISTS "communications_meta"."MetaInstagramAccount" (
  "connectionId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "externalAccountId" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "linkedFacebookPageId" TEXT,
  "name" TEXT,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "username" TEXT NOT NULL,
  CONSTRAINT "MetaInstagramAccount_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "MetaInstagramAccount_external_key" ON "communications_meta"."MetaInstagramAccount" ("connectionId", "externalAccountId");
CREATE TABLE IF NOT EXISTS "communications_meta"."MetaPost" (
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "createdById" TEXT,
  "externalPostId" TEXT,
  "id" TEXT NOT NULL,
  "instagramAccountId" TEXT,
  "link" TEXT,
  "message" TEXT,
  "network" TEXT NOT NULL,
  "pageId" TEXT,
  "publishedAt" TIMESTAMP(3),
  "scheduledAt" TIMESTAMP(3),
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MetaPost_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "MetaPost_instagram_external_key" ON "communications_meta"."MetaPost" ("instagramAccountId", "externalPostId");
CREATE UNIQUE INDEX IF NOT EXISTS "MetaPost_page_external_key" ON "communications_meta"."MetaPost" ("pageId", "externalPostId");
CREATE INDEX IF NOT EXISTS "MetaPost_status_schedule_idx" ON "communications_meta"."MetaPost" ("status", "scheduledAt");
CREATE TABLE IF NOT EXISTS "communications_meta"."MetaPostInsightSnapshot" (
  "clicks" INT8 NOT NULL,
  "comments" INT8 NOT NULL,
  "id" TEXT NOT NULL,
  "impressions" INT8 NOT NULL,
  "likes" INT8 NOT NULL,
  "measuredAt" TIMESTAMP(3) NOT NULL,
  "postId" TEXT NOT NULL,
  "providerMetrics" JSONB,
  "reach" INT8 NOT NULL,
  "saves" INT8 NOT NULL,
  "shares" INT8 NOT NULL,
  CONSTRAINT "MetaPostInsightSnapshot_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "MetaPostInsightSnapshot_post_measured_key" ON "communications_meta"."MetaPostInsightSnapshot" ("postId", "measuredAt");
CREATE TABLE IF NOT EXISTS "communications_meta"."MetaWebhookReceipt" (
  "dedupeKey" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "objectType" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "processedAt" TIMESTAMP(3),
  "receivedAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "signatureValid" BOOL NOT NULL,
  "status" TEXT NOT NULL,
  CONSTRAINT "MetaWebhookReceipt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MetaWebhookReceipt_status_idx" ON "communications_meta"."MetaWebhookReceipt" ("status", "receivedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "MetaWebhookReceipt_dedupe_key" ON "communications_meta"."MetaWebhookReceipt" ("dedupeKey");
CREATE TABLE IF NOT EXISTS "communications_telegram"."TelegramBot" (
  "connectionId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "displayName" TEXT,
  "externalBotId" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "username" TEXT,
  CONSTRAINT "TelegramBot_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TelegramBot_external_key" ON "communications_telegram"."TelegramBot" ("connectionId", "externalBotId");
CREATE TABLE IF NOT EXISTS "communications_telegram"."TelegramChat" (
  "botId" TEXT NOT NULL,
  "chatType" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "externalChatId" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "title" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "username" TEXT,
  CONSTRAINT "TelegramChat_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TelegramChat_external_key" ON "communications_telegram"."TelegramChat" ("botId", "externalChatId");
CREATE TABLE IF NOT EXISTS "communications_telegram"."TelegramMessage" (
  "botId" TEXT NOT NULL,
  "chatId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "direction" TEXT NOT NULL,
  "externalMessageId" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "sentAt" TIMESTAMP(3),
  "textBody" TEXT,
  CONSTRAINT "TelegramMessage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "TelegramMessage_chat_sent_idx" ON "communications_telegram"."TelegramMessage" ("chatId", "sentAt");
CREATE UNIQUE INDEX IF NOT EXISTS "TelegramMessage_external_key" ON "communications_telegram"."TelegramMessage" ("botId", "chatId", "externalMessageId");
CREATE TABLE IF NOT EXISTS "communications_telegram"."TelegramUpdateReceipt" (
  "botId" TEXT NOT NULL,
  "externalUpdateId" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "processedAt" TIMESTAMP(3),
  "receivedAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "status" TEXT NOT NULL,
  CONSTRAINT "TelegramUpdateReceipt_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TelegramUpdateReceipt_external_key" ON "communications_telegram"."TelegramUpdateReceipt" ("botId", "externalUpdateId");
CREATE TABLE IF NOT EXISTS "storage"."BlobObject" (
  "accessMode" TEXT NOT NULL,
  "bucket" TEXT NOT NULL,
  "byteSize" INT8 NOT NULL,
  "checksumSha256" TEXT NOT NULL,
  "classification" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "encryptionKeyRef" TEXT,
  "id" TEXT NOT NULL,
  "legalHold" BOOL NOT NULL,
  "mimeType" TEXT NOT NULL,
  "objectKey" TEXT NOT NULL,
  "objectVersion" TEXT,
  "ownerDomain" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "retentionUntil" TIMESTAMP(3),
  "storageProvider" TEXT NOT NULL,
  "uploadedById" TEXT,
  "verifiedAt" TIMESTAMP(3),
  CONSTRAINT "BlobObject_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "BlobObject_access_idx" ON "storage"."BlobObject" ("classification", "accessMode");
CREATE UNIQUE INDEX IF NOT EXISTS "BlobObject_object_key" ON "storage"."BlobObject" ("storageProvider", "bucket", "objectKey");
CREATE INDEX IF NOT EXISTS "BlobObject_owner_idx" ON "storage"."BlobObject" ("ownerDomain", "ownerId");
CREATE TABLE IF NOT EXISTS "documents"."TemplateDefinition" (
  "code" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "family" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "locale" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "ownerId" TEXT,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TemplateDefinition_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TemplateDefinition_family_code_locale_key" ON "documents"."TemplateDefinition" ("family", "code", "locale");
CREATE INDEX IF NOT EXISTS "TemplateDefinition_family_status_idx" ON "documents"."TemplateDefinition" ("family", "status");
CREATE TABLE IF NOT EXISTS "documents"."TemplateRevision" (
  "body" TEXT NOT NULL,
  "changeNote" TEXT,
  "checksumSha256" TEXT NOT NULL,
  "contentType" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "createdById" TEXT,
  "definitionId" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "revision" INT4 NOT NULL,
  CONSTRAINT "TemplateRevision_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "TemplateRevision_checksum_idx" ON "documents"."TemplateRevision" ("checksumSha256");
CREATE UNIQUE INDEX IF NOT EXISTS "TemplateRevision_definition_revision_key" ON "documents"."TemplateRevision" ("definitionId", "revision");
CREATE TABLE IF NOT EXISTS "documents"."TemplateVariable" (
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "defaultValue" TEXT,
  "definitionId" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "required" BOOL NOT NULL,
  "source" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "validation" TEXT,
  "valueType" TEXT NOT NULL,
  CONSTRAINT "TemplateVariable_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "TemplateVariable_definition_key_key" ON "documents"."TemplateVariable" ("definitionId", "key");
CREATE TABLE IF NOT EXISTS "documents"."GeneratedDocument" (
  "blobObjectId" TEXT,
  "checksumSha256" TEXT,
  "error" TEXT,
  "family" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "mimeType" TEXT,
  "renderStatus" TEXT NOT NULL,
  "renderedAt" TIMESTAMP(3),
  "requestedAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "requestedById" TEXT,
  "sourceDomain" TEXT NOT NULL,
  "sourceId" TEXT NOT NULL,
  "templateRevisionId" TEXT,
  CONSTRAINT "GeneratedDocument_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "GeneratedDocument_source_idx" ON "documents"."GeneratedDocument" ("sourceDomain", "sourceId");
CREATE INDEX IF NOT EXISTS "GeneratedDocument_status_idx" ON "documents"."GeneratedDocument" ("renderStatus", "requestedAt");
CREATE INDEX IF NOT EXISTS "GeneratedDocument_template_idx" ON "documents"."GeneratedDocument" ("templateRevisionId");
CREATE TABLE IF NOT EXISTS "documents"."TemplatePackageTransfer" (
  "blobObjectId" TEXT,
  "checksumSha256" TEXT NOT NULL,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "direction" TEXT NOT NULL,
  "error" TEXT,
  "family" TEXT,
  "formatVersion" INT4 NOT NULL,
  "id" TEXT NOT NULL,
  "requestedById" TEXT,
  "status" TEXT NOT NULL,
  CONSTRAINT "TemplatePackageTransfer_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "TemplatePackageTransfer_checksum_idx" ON "documents"."TemplatePackageTransfer" ("checksumSha256");
CREATE INDEX IF NOT EXISTS "TemplatePackageTransfer_status_idx" ON "documents"."TemplatePackageTransfer" ("status", "createdAt");
CREATE TABLE IF NOT EXISTS "system"."OutboxJob" (
  "attempts" INT4 NOT NULL,
  "availableAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "dedupeKey" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "jobType" TEXT NOT NULL,
  "lastError" TEXT,
  "leaseExpiresAt" TIMESTAMP(3),
  "leaseOwner" TEXT,
  "maxAttempts" INT4 NOT NULL,
  "payload" JSONB NOT NULL,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OutboxJob_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "OutboxJob_claim_idx" ON "system"."OutboxJob" ("status", "availableAt");
CREATE UNIQUE INDEX IF NOT EXISTS "OutboxJob_dedupeKey_key" ON "system"."OutboxJob" ("dedupeKey");
CREATE INDEX IF NOT EXISTS "OutboxJob_lease_idx" ON "system"."OutboxJob" ("leaseExpiresAt");
CREATE TABLE IF NOT EXISTS "system"."OutboxAttempt" (
  "attemptNo" INT4 NOT NULL,
  "error" TEXT,
  "finishedAt" TIMESTAMP(3),
  "id" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "outcome" TEXT NOT NULL,
  "response" JSONB,
  "startedAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  CONSTRAINT "OutboxAttempt_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "OutboxAttempt_job_attempt_key" ON "system"."OutboxAttempt" ("jobId", "attemptNo");
CREATE INDEX IF NOT EXISTS "OutboxAttempt_outcome_idx" ON "system"."OutboxAttempt" ("outcome", "startedAt");
CREATE TABLE IF NOT EXISTS "finance_paypal"."PayPalOrder" (
  "amount" NUMERIC NOT NULL,
  "captureResponse" JSONB,
  "completedAt" TIMESTAMP(3),
  "createResponse" JSONB,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "currency" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "intent" TEXT NOT NULL,
  "orderId" TEXT NOT NULL,
  "paymentId" TEXT,
  "requestId" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PayPalOrder_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PayPalOrder_payment_idx" ON "finance_paypal"."PayPalOrder" ("paymentId");
CREATE INDEX IF NOT EXISTS "PayPalOrder_status_idx" ON "finance_paypal"."PayPalOrder" ("status", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "PayPalOrder_orderId_key" ON "finance_paypal"."PayPalOrder" ("orderId");
CREATE UNIQUE INDEX IF NOT EXISTS "PayPalOrder_requestId_key" ON "finance_paypal"."PayPalOrder" ("requestId");
CREATE TABLE IF NOT EXISTS "finance_paypal"."PayPalCapture" (
  "amount" NUMERIC NOT NULL,
  "captureId" TEXT NOT NULL,
  "capturedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "currency" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "invoiceId" TEXT,
  "orderId" TEXT NOT NULL,
  "response" JSONB,
  "sellerId" TEXT,
  "status" TEXT NOT NULL,
  CONSTRAINT "PayPalCapture_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PayPalCapture_invoice_idx" ON "finance_paypal"."PayPalCapture" ("invoiceId");
CREATE INDEX IF NOT EXISTS "PayPalCapture_order_idx" ON "finance_paypal"."PayPalCapture" ("orderId");
CREATE INDEX IF NOT EXISTS "PayPalCapture_status_idx" ON "finance_paypal"."PayPalCapture" ("status", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "PayPalCapture_captureId_key" ON "finance_paypal"."PayPalCapture" ("captureId");
CREATE TABLE IF NOT EXISTS "finance_paypal"."PayPalRefundRecord" (
  "amount" NUMERIC NOT NULL,
  "captureId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "currency" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "reason" TEXT,
  "refundId" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "response" JSONB,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PayPalRefundRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PayPalRefundRecord_capture_idx" ON "finance_paypal"."PayPalRefundRecord" ("captureId");
CREATE INDEX IF NOT EXISTS "PayPalRefundRecord_status_idx" ON "finance_paypal"."PayPalRefundRecord" ("status", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "PayPalRefundRecord_refundId_key" ON "finance_paypal"."PayPalRefundRecord" ("refundId");
CREATE UNIQUE INDEX IF NOT EXISTS "PayPalRefundRecord_requestId_key" ON "finance_paypal"."PayPalRefundRecord" ("requestId");
CREATE TABLE IF NOT EXISTS "finance_paypal"."PayPalPayoutRecord" (
  "amount" NUMERIC NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "currency" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "payoutBatchId" TEXT NOT NULL,
  "payoutItemId" TEXT,
  "providerStatus" TEXT,
  "recipient" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "response" JSONB,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PayPalPayoutRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PayPalPayoutRecord_batch_idx" ON "finance_paypal"."PayPalPayoutRecord" ("payoutBatchId");
CREATE INDEX IF NOT EXISTS "PayPalPayoutRecord_status_idx" ON "finance_paypal"."PayPalPayoutRecord" ("status", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "PayPalPayoutRecord_requestId_key" ON "finance_paypal"."PayPalPayoutRecord" ("requestId");
CREATE TABLE IF NOT EXISTS "finance_paypal"."PayPalDisputeRecord" (
  "amount" NUMERIC,
  "captureId" TEXT,
  "currency" TEXT,
  "disputeId" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "openedAt" TIMESTAMP(3),
  "reason" TEXT,
  "response" JSONB,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PayPalDisputeRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PayPalDisputeRecord_capture_idx" ON "finance_paypal"."PayPalDisputeRecord" ("captureId");
CREATE INDEX IF NOT EXISTS "PayPalDisputeRecord_status_idx" ON "finance_paypal"."PayPalDisputeRecord" ("status", "openedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "PayPalDisputeRecord_disputeId_key" ON "finance_paypal"."PayPalDisputeRecord" ("disputeId");
CREATE TABLE IF NOT EXISTS "finance_paypal"."PayPalWebhookReceipt" (
  "attempts" INT4 NOT NULL,
  "dedupeKey" TEXT NOT NULL,
  "error" TEXT,
  "eventId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "processedAt" TIMESTAMP(3),
  "receivedAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "signatureValid" BOOL NOT NULL,
  "status" TEXT NOT NULL,
  "transmissionId" TEXT,
  CONSTRAINT "PayPalWebhookReceipt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PayPalWebhookReceipt_status_idx" ON "finance_paypal"."PayPalWebhookReceipt" ("status", "receivedAt");
CREATE INDEX IF NOT EXISTS "PayPalWebhookReceipt_type_idx" ON "finance_paypal"."PayPalWebhookReceipt" ("eventType", "receivedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "PayPalWebhookReceipt_dedupe_key" ON "finance_paypal"."PayPalWebhookReceipt" ("dedupeKey");
CREATE TABLE IF NOT EXISTS "finance_payhero"."PayHeroCollection" (
  "amount" NUMERIC NOT NULL,
  "channelId" TEXT,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "currency" TEXT NOT NULL,
  "externalReference" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "paymentId" TEXT,
  "phoneNumber" TEXT NOT NULL,
  "providerTransactionId" TEXT,
  "request" JSONB,
  "response" JSONB,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PayHeroCollection_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PayHeroCollection_phone_idx" ON "finance_payhero"."PayHeroCollection" ("phoneNumber", "createdAt");
CREATE INDEX IF NOT EXISTS "PayHeroCollection_providerTransaction_idx" ON "finance_payhero"."PayHeroCollection" ("providerTransactionId");
CREATE INDEX IF NOT EXISTS "PayHeroCollection_status_idx" ON "finance_payhero"."PayHeroCollection" ("status", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "PayHeroCollection_externalReference_key" ON "finance_payhero"."PayHeroCollection" ("externalReference");
CREATE TABLE IF NOT EXISTS "finance_payhero"."PayHeroPayoutRecord" (
  "amount" NUMERIC NOT NULL,
  "channelId" TEXT,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "currency" TEXT NOT NULL,
  "externalReference" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "payoutId" TEXT,
  "payoutType" TEXT NOT NULL,
  "providerTransactionId" TEXT,
  "recipient" TEXT NOT NULL,
  "request" JSONB,
  "response" JSONB,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PayHeroPayoutRecord_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PayHeroPayoutRecord_providerTransaction_idx" ON "finance_payhero"."PayHeroPayoutRecord" ("providerTransactionId");
CREATE INDEX IF NOT EXISTS "PayHeroPayoutRecord_type_status_idx" ON "finance_payhero"."PayHeroPayoutRecord" ("payoutType", "status");
CREATE UNIQUE INDEX IF NOT EXISTS "PayHeroPayoutRecord_externalReference_key" ON "finance_payhero"."PayHeroPayoutRecord" ("externalReference");
CREATE TABLE IF NOT EXISTS "finance_payhero"."PayHeroWalletSnapshot" (
  "available" NUMERIC NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "currency" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "providerAsOf" TIMESTAMP(3),
  "response" JSONB,
  "walletId" TEXT,
  "walletType" TEXT NOT NULL,
  CONSTRAINT "PayHeroWalletSnapshot_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PayHeroWalletSnapshot_type_time_idx" ON "finance_payhero"."PayHeroWalletSnapshot" ("walletType", "createdAt");
CREATE TABLE IF NOT EXISTS "finance_payhero"."PayHeroWalletTopUp" (
  "amount" NUMERIC NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "currency" TEXT NOT NULL,
  "externalReference" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "providerTransactionId" TEXT,
  "request" JSONB,
  "response" JSONB,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PayHeroWalletTopUp_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PayHeroWalletTopUp_status_idx" ON "finance_payhero"."PayHeroWalletTopUp" ("status", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "PayHeroWalletTopUp_reference_key" ON "finance_payhero"."PayHeroWalletTopUp" ("externalReference");
CREATE TABLE IF NOT EXISTS "finance_payhero"."PayHeroCallback" (
  "attempts" INT4 NOT NULL,
  "dedupeKey" TEXT NOT NULL,
  "error" TEXT,
  "eventType" TEXT NOT NULL,
  "externalEventId" TEXT,
  "id" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "processedAt" TIMESTAMP(3),
  "receivedAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "signatureValid" BOOL NOT NULL,
  "status" TEXT NOT NULL,
  CONSTRAINT "PayHeroCallback_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PayHeroCallback_status_idx" ON "finance_payhero"."PayHeroCallback" ("status", "receivedAt");
CREATE INDEX IF NOT EXISTS "PayHeroCallback_type_idx" ON "finance_payhero"."PayHeroCallback" ("eventType", "receivedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "PayHeroCallback_dedupe_key" ON "finance_payhero"."PayHeroCallback" ("dedupeKey");
CREATE TABLE IF NOT EXISTS "finance_daraja"."DarajaC2BRegistration" (
  "confirmationUrl" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "environment" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "request" JSONB,
  "response" JSONB,
  "responseType" TEXT NOT NULL,
  "shortcode" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "validationUrl" TEXT NOT NULL,
  CONSTRAINT "DarajaC2BRegistration_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "DarajaC2BRegistration_shortcode_environment_key" ON "finance_daraja"."DarajaC2BRegistration" ("shortcode", "environment");
CREATE TABLE IF NOT EXISTS "finance_daraja"."DarajaC2BReceipt" (
  "accountReference" TEXT,
  "amount" NUMERIC NOT NULL,
  "id" TEXT NOT NULL,
  "invoiceNumber" TEXT,
  "organizationShortcode" TEXT,
  "phoneNumber" TEXT,
  "rawPayload" JSONB NOT NULL,
  "receiptNumber" TEXT NOT NULL,
  "receivedAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "transactionTime" TIMESTAMP(3),
  "transactionType" TEXT,
  CONSTRAINT "DarajaC2BReceipt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "DarajaC2BReceipt_account_idx" ON "finance_daraja"."DarajaC2BReceipt" ("accountReference", "receivedAt");
CREATE INDEX IF NOT EXISTS "DarajaC2BReceipt_phone_idx" ON "finance_daraja"."DarajaC2BReceipt" ("phoneNumber", "receivedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "DarajaC2BReceipt_receiptNumber_key" ON "finance_daraja"."DarajaC2BReceipt" ("receiptNumber");
CREATE TABLE IF NOT EXISTS "finance_daraja"."DarajaStkRequest" (
  "accountReference" TEXT NOT NULL,
  "amount" NUMERIC NOT NULL,
  "checkoutRequestId" TEXT,
  "completedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "currency" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "merchantRequestId" TEXT,
  "paymentId" TEXT,
  "phoneNumber" TEXT NOT NULL,
  "request" JSONB,
  "response" JSONB,
  "resultCode" TEXT,
  "resultDescription" TEXT,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DarajaStkRequest_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "DarajaStkRequest_merchant_idx" ON "finance_daraja"."DarajaStkRequest" ("merchantRequestId");
CREATE INDEX IF NOT EXISTS "DarajaStkRequest_phone_idx" ON "finance_daraja"."DarajaStkRequest" ("phoneNumber", "createdAt");
CREATE INDEX IF NOT EXISTS "DarajaStkRequest_status_idx" ON "finance_daraja"."DarajaStkRequest" ("status", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "DarajaStkRequest_checkout_key" ON "finance_daraja"."DarajaStkRequest" ("checkoutRequestId");
CREATE TABLE IF NOT EXISTS "finance_daraja"."DarajaStkCallback" (
  "amount" NUMERIC,
  "checkoutRequestId" TEXT NOT NULL,
  "dedupeKey" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "merchantRequestId" TEXT,
  "payload" JSONB NOT NULL,
  "phoneNumber" TEXT,
  "processedAt" TIMESTAMP(3),
  "receiptNumber" TEXT,
  "receivedAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "resultCode" TEXT,
  "resultDescription" TEXT,
  "transactionDate" TIMESTAMP(3),
  CONSTRAINT "DarajaStkCallback_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "DarajaStkCallback_checkout_idx" ON "finance_daraja"."DarajaStkCallback" ("checkoutRequestId");
CREATE UNIQUE INDEX IF NOT EXISTS "DarajaStkCallback_dedupe_key" ON "finance_daraja"."DarajaStkCallback" ("dedupeKey");
CREATE TABLE IF NOT EXISTS "finance_daraja"."DarajaDisbursement" (
  "amount" NUMERIC NOT NULL,
  "completedAt" TIMESTAMP(3),
  "conversationId" TEXT,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "currency" TEXT NOT NULL,
  "flow" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "originatorConversationId" TEXT,
  "paymentId" TEXT,
  "recipient" TEXT NOT NULL,
  "request" JSONB,
  "response" JSONB,
  "resultCode" TEXT,
  "resultDescription" TEXT,
  "shortcode" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DarajaDisbursement_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "DarajaDisbursement_flow_status_idx" ON "finance_daraja"."DarajaDisbursement" ("flow", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "DarajaDisbursement_recipient_idx" ON "finance_daraja"."DarajaDisbursement" ("recipient", "createdAt");
CREATE UNIQUE INDEX IF NOT EXISTS "DarajaDisbursement_conversation_key" ON "finance_daraja"."DarajaDisbursement" ("conversationId");
CREATE TABLE IF NOT EXISTS "finance_daraja"."DarajaReversal" (
  "amount" NUMERIC NOT NULL,
  "conversationId" TEXT,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "id" TEXT NOT NULL,
  "originalReceipt" TEXT NOT NULL,
  "receiverParty" TEXT NOT NULL,
  "request" JSONB,
  "response" JSONB,
  "resultCode" TEXT,
  "resultDescription" TEXT,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DarajaReversal_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "DarajaReversal_receipt_status_idx" ON "finance_daraja"."DarajaReversal" ("originalReceipt", "status");
CREATE UNIQUE INDEX IF NOT EXISTS "DarajaReversal_conversation_key" ON "finance_daraja"."DarajaReversal" ("conversationId");
CREATE TABLE IF NOT EXISTS "finance_daraja"."DarajaStatusQuery" (
  "completedAt" TIMESTAMP(3),
  "conversationId" TEXT,
  "id" TEXT NOT NULL,
  "originatorConversationId" TEXT,
  "queriedAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "request" JSONB,
  "response" JSONB,
  "resultCode" TEXT,
  "resultDescription" TEXT,
  "status" TEXT NOT NULL,
  "transactionId" TEXT NOT NULL,
  CONSTRAINT "DarajaStatusQuery_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "DarajaStatusQuery_transaction_idx" ON "finance_daraja"."DarajaStatusQuery" ("transactionId", "queriedAt");
CREATE TABLE IF NOT EXISTS "finance_daraja"."DarajaBalanceQuery" (
  "balanceText" TEXT,
  "completedAt" TIMESTAMP(3),
  "conversationId" TEXT,
  "id" TEXT NOT NULL,
  "queriedAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "request" JSONB,
  "response" JSONB,
  "resultCode" TEXT,
  "resultDescription" TEXT,
  "shortcode" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  CONSTRAINT "DarajaBalanceQuery_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "DarajaBalanceQuery_shortcode_time_idx" ON "finance_daraja"."DarajaBalanceQuery" ("shortcode", "queriedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "DarajaBalanceQuery_conversation_key" ON "finance_daraja"."DarajaBalanceQuery" ("conversationId");
CREATE TABLE IF NOT EXISTS "finance_daraja"."DarajaCallback" (
  "attempts" INT4 NOT NULL,
  "callbackType" TEXT NOT NULL,
  "dedupeKey" TEXT NOT NULL,
  "error" TEXT,
  "externalEventId" TEXT,
  "id" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "processedAt" TIMESTAMP(3),
  "receivedAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "signatureValid" BOOL NOT NULL,
  "status" TEXT NOT NULL,
  CONSTRAINT "DarajaCallback_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "DarajaCallback_status_idx" ON "finance_daraja"."DarajaCallback" ("status", "receivedAt");
CREATE INDEX IF NOT EXISTS "DarajaCallback_type_idx" ON "finance_daraja"."DarajaCallback" ("callbackType", "receivedAt");
CREATE UNIQUE INDEX IF NOT EXISTS "DarajaCallback_dedupe_key" ON "finance_daraja"."DarajaCallback" ("dedupeKey");
GRANT USAGE ON SCHEMA "communications_zoho" TO CURRENT_USER;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "communications_zoho" TO CURRENT_USER;
GRANT USAGE ON SCHEMA "communications_whatsapp" TO CURRENT_USER;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "communications_whatsapp" TO CURRENT_USER;
GRANT USAGE ON SCHEMA "communications_meta" TO CURRENT_USER;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "communications_meta" TO CURRENT_USER;
CREATE INDEX IF NOT EXISTS "WhatsAppMessage_phone_created_idx" ON communications_whatsapp."WhatsAppMessage" ("phoneNumberId", "createdAt");
CREATE INDEX IF NOT EXISTS "MetaPost_created_idx" ON communications_meta."MetaPost" ("createdAt");
CREATE INDEX IF NOT EXISTS "TelegramChat_bot_updated_idx" ON communications_telegram."TelegramChat" ("botId", "updatedAt");
GRANT USAGE ON SCHEMA "communications_telegram" TO CURRENT_USER;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "communications_telegram" TO CURRENT_USER;
GRANT USAGE ON SCHEMA "storage" TO CURRENT_USER;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "storage" TO CURRENT_USER;
GRANT USAGE ON SCHEMA "documents" TO CURRENT_USER;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "documents" TO CURRENT_USER;
GRANT USAGE ON SCHEMA "system" TO CURRENT_USER;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "system" TO CURRENT_USER;
GRANT USAGE ON SCHEMA "finance_paypal" TO CURRENT_USER;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "finance_paypal" TO CURRENT_USER;
GRANT USAGE ON SCHEMA "finance_payhero" TO CURRENT_USER;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "finance_payhero" TO CURRENT_USER;
GRANT USAGE ON SCHEMA "finance_daraja" TO CURRENT_USER;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "finance_daraja" TO CURRENT_USER;



CREATE OR REPLACE FUNCTION system.claim_outbox_jobs(p_owner text, p_limit integer DEFAULT 20, p_lease_seconds integer DEFAULT 60)
RETURNS SETOF system."OutboxJob" LANGUAGE plpgsql AS $$
BEGIN
  UPDATE system."OutboxJob"
     SET status = 'DEAD', "lastError" = coalesce("lastError", 'Maximum attempts exhausted'),
         "leaseOwner" = NULL, "leaseExpiresAt" = NULL, "updatedAt" = now()
   WHERE attempts >= "maxAttempts"
     AND ((status IN ('QUEUED', 'RETRY') AND "availableAt" <= now())
       OR (status = 'PROCESSING' AND "leaseExpiresAt" <= now()));

  RETURN QUERY
  UPDATE system."OutboxJob" AS job
     SET status = 'PROCESSING', "leaseOwner" = p_owner,
         "leaseExpiresAt" = now() + make_interval(secs => GREATEST(10, LEAST(p_lease_seconds, 900))),
         attempts = job.attempts + 1, "updatedAt" = now()
   WHERE job.id IN (
     SELECT id FROM system."OutboxJob"
      WHERE attempts < "maxAttempts"
        AND ((status IN ('QUEUED', 'RETRY') AND "availableAt" <= now())
          OR (status = 'PROCESSING' AND "leaseExpiresAt" <= now()))
      ORDER BY "availableAt", "createdAt"
      FOR UPDATE SKIP LOCKED LIMIT GREATEST(1, LEAST(p_limit, 100))
   )
  RETURNING job.*;
END;
$$;
CREATE OR REPLACE FUNCTION documents.reject_template_revision_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Template revisions are immutable; create a new revision';
END;
$$;
CREATE OR REPLACE FUNCTION finance.reject_posted_ledger_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND OLD.status = 'POSTED' THEN
    RAISE EXCEPTION 'Posted ledger entries are immutable; post a correcting entry';
  ELSIF TG_OP = 'UPDATE' AND OLD.status = 'POSTED' THEN
    RAISE EXCEPTION 'Posted ledger entries are immutable; post a correcting entry';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS posted_ledger_immutable ON finance."LedgerEntry";
CREATE TRIGGER posted_ledger_immutable BEFORE UPDATE OR DELETE ON finance."LedgerEntry"
FOR EACH ROW EXECUTE FUNCTION finance.reject_posted_ledger_mutation();

CREATE OR REPLACE FUNCTION system.reject_provider_receipt_mutation()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Provider receipts are immutable and cannot be deleted';
  END IF;
  IF (to_jsonb(NEW) - ARRAY['status', 'attempts', 'error', 'processedAt'])
     IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status', 'attempts', 'error', 'processedAt']) THEN
    RAISE EXCEPTION 'Provider receipt identity and payload are immutable';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS template_revision_immutable ON documents."TemplateRevision";
CREATE TRIGGER template_revision_immutable BEFORE UPDATE OR DELETE ON documents."TemplateRevision"
FOR EACH ROW EXECUTE FUNCTION documents.reject_template_revision_mutation();
DROP TRIGGER IF EXISTS whatsapp_template_revision_immutable ON communications_whatsapp."WhatsAppTemplateRevision";
CREATE TRIGGER whatsapp_template_revision_immutable BEFORE UPDATE OR DELETE ON communications_whatsapp."WhatsAppTemplateRevision"
FOR EACH ROW EXECUTE FUNCTION documents.reject_template_revision_mutation();
DROP TRIGGER IF EXISTS wa_receipt_immutable ON communications_whatsapp."WhatsAppWebhookReceipt";
CREATE TRIGGER wa_receipt_immutable BEFORE UPDATE OR DELETE ON communications_whatsapp."WhatsAppWebhookReceipt"
FOR EACH ROW EXECUTE FUNCTION system.reject_provider_receipt_mutation();
DROP TRIGGER IF EXISTS meta_receipt_immutable ON communications_meta."MetaWebhookReceipt";
CREATE TRIGGER meta_receipt_immutable BEFORE UPDATE OR DELETE ON communications_meta."MetaWebhookReceipt"
FOR EACH ROW EXECUTE FUNCTION system.reject_provider_receipt_mutation();
DROP TRIGGER IF EXISTS telegram_receipt_immutable ON communications_telegram."TelegramUpdateReceipt";
CREATE TRIGGER telegram_receipt_immutable BEFORE UPDATE OR DELETE ON communications_telegram."TelegramUpdateReceipt"
FOR EACH ROW EXECUTE FUNCTION system.reject_provider_receipt_mutation();
DROP TRIGGER IF EXISTS paypal_receipt_immutable ON finance_paypal."PayPalWebhookReceipt";
CREATE TRIGGER paypal_receipt_immutable BEFORE UPDATE OR DELETE ON finance_paypal."PayPalWebhookReceipt"
FOR EACH ROW EXECUTE FUNCTION system.reject_provider_receipt_mutation();
DROP TRIGGER IF EXISTS payhero_receipt_immutable ON finance_payhero."PayHeroCallback";
CREATE TRIGGER payhero_receipt_immutable BEFORE UPDATE OR DELETE ON finance_payhero."PayHeroCallback"
FOR EACH ROW EXECUTE FUNCTION system.reject_provider_receipt_mutation();
DROP TRIGGER IF EXISTS daraja_receipt_immutable ON finance_daraja."DarajaCallback";
CREATE TRIGGER daraja_receipt_immutable BEFORE UPDATE OR DELETE ON finance_daraja."DarajaCallback"
FOR EACH ROW EXECUTE FUNCTION system.reject_provider_receipt_mutation();
DROP TRIGGER IF EXISTS daraja_stk_receipt_immutable ON finance_daraja."DarajaStkCallback";
CREATE TRIGGER daraja_stk_receipt_immutable BEFORE UPDATE OR DELETE ON finance_daraja."DarajaStkCallback"
FOR EACH ROW EXECUTE FUNCTION system.reject_provider_receipt_mutation();
CREATE OR REPLACE VIEW analytics.finance_transaction_daily AS
SELECT "provider", "currency", date_trunc('day', "occurredAt")::date AS business_date,
       "direction", "status", count(*)::bigint AS transaction_count,
       sum("amount") AS gross_amount, sum("fee") AS fees, sum("net") AS net_amount
  FROM finance."FinanceTransaction"
 GROUP BY "provider", "currency", date_trunc('day', "occurredAt")::date, "direction", "status";
CREATE MATERIALIZED VIEW IF NOT EXISTS analytics.meta_post_daily_performance AS
SELECT post."network", post.id AS post_id, date_trunc('day', snapshot."measuredAt")::date AS measured_date,
       max(snapshot."impressions") AS impressions, max(snapshot."reach") AS reach,
       max(snapshot."likes") AS likes, max(snapshot."comments") AS comments,
       max(snapshot."shares") AS shares, max(snapshot."saves") AS saves, max(snapshot."clicks") AS clicks
  FROM communications_meta."MetaPost" post
  JOIN communications_meta."MetaPostInsightSnapshot" snapshot ON snapshot."postId" = post.id
 GROUP BY post."network", post.id, date_trunc('day', snapshot."measuredAt")::date;
CREATE UNIQUE INDEX IF NOT EXISTS meta_post_daily_performance_key
 ON analytics.meta_post_daily_performance (post_id, measured_date);
CREATE OR REPLACE FUNCTION analytics.refresh_meta_post_daily_performance()
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  REFRESH MATERIALIZED VIEW analytics.meta_post_daily_performance;
END;
$$;




-- Additional provider lifecycle tables emitted from the authoritative contract.
CREATE TABLE IF NOT EXISTS "communications_meta"."MetaDirectMessage" (
  "accountId" TEXT NOT NULL,
  "connectionId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "direction" TEXT NOT NULL,
  "externalMessageId" TEXT,
  "id" TEXT NOT NULL,
  "network" TEXT NOT NULL,
  "recipientId" TEXT NOT NULL,
  "sentAt" TIMESTAMP(3),
  "status" TEXT DEFAULT 'SENT' NOT NULL,
  "textBody" TEXT,
  CONSTRAINT "MetaDirectMessage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "MetaDirectMessage_account_external_key" ON "communications_meta"."MetaDirectMessage" ("accountId", "externalMessageId");
CREATE INDEX IF NOT EXISTS "MetaDirectMessage_recipient_time_idx" ON "communications_meta"."MetaDirectMessage" ("recipientId", "sentAt");
CREATE TABLE IF NOT EXISTS "communications_meta"."MetaPublishingJob" (
  "attempts" INTEGER DEFAULT 0 NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "id" TEXT NOT NULL,
  "lastError" TEXT,
  "network" TEXT NOT NULL,
  "postId" TEXT NOT NULL,
  "providerJobId" TEXT,
  "publishedAt" TIMESTAMP(3),
  "scheduledAt" TIMESTAMP(3),
  "status" TEXT DEFAULT 'QUEUED' NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MetaPublishingJob_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "MetaPublishingJob_due_idx" ON "communications_meta"."MetaPublishingJob" ("status", "scheduledAt");
CREATE UNIQUE INDEX IF NOT EXISTS "MetaPublishingJob_post_network_key" ON "communications_meta"."MetaPublishingJob" ("postId", "network");
CREATE TABLE IF NOT EXISTS "communications_whatsapp"."WhatsAppConsent" (
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "evidence" TEXT,
  "grantedAt" TIMESTAMP(3),
  "id" TEXT NOT NULL,
  "phoneNumber" TEXT NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "source" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "WhatsAppConsent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "WhatsAppConsent_phone_status_idx" ON "communications_whatsapp"."WhatsAppConsent" ("phoneNumber", "status");
CREATE TABLE IF NOT EXISTS "communications_whatsapp"."WhatsAppMessageMedia" (
  "blobObjectId" TEXT,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "externalMediaId" TEXT,
  "filename" TEXT,
  "id" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "mimeType" TEXT,
  CONSTRAINT "WhatsAppMessageMedia_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "WhatsAppMessageMedia_blob_idx" ON "communications_whatsapp"."WhatsAppMessageMedia" ("blobObjectId");
CREATE INDEX IF NOT EXISTS "WhatsAppMessageMedia_message_idx" ON "communications_whatsapp"."WhatsAppMessageMedia" ("messageId");
CREATE TABLE IF NOT EXISTS "communications_zoho"."ZohoProtocolConfiguration" (
  "authMode" TEXT DEFAULT 'OAUTH2' NOT NULL,
  "createdAt" TIMESTAMP(3) DEFAULT now() NOT NULL,
  "enabled" BOOLEAN DEFAULT TRUE NOT NULL,
  "host" TEXT NOT NULL,
  "id" TEXT NOT NULL,
  "lastError" TEXT,
  "lastProbeAt" TIMESTAMP(3),
  "lastSyncAt" TIMESTAMP(3),
  "mailboxId" TEXT NOT NULL,
  "port" INTEGER NOT NULL,
  "protocol" TEXT NOT NULL,
  "secretReference" TEXT,
  "securityMode" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ZohoProtocolConfiguration_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ZohoProtocolConfiguration_mailbox_protocol_key" ON "communications_zoho"."ZohoProtocolConfiguration" ("mailboxId", "protocol");
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "communications_zoho" TO CURRENT_USER;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "communications_whatsapp" TO CURRENT_USER;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA "communications_meta" TO CURRENT_USER;

-- Add relational constraints after every provider-owned table exists.
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ZohoMailboxFolder_mailboxId_fkey' AND connamespace='communications_zoho'::regnamespace) THEN ALTER TABLE "communications_zoho"."ZohoMailboxFolder" ADD CONSTRAINT "ZohoMailboxFolder_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES "communications_zoho"."ZohoMailbox"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ZohoMailboxThread_mailboxId_fkey' AND connamespace='communications_zoho'::regnamespace) THEN ALTER TABLE "communications_zoho"."ZohoMailboxThread" ADD CONSTRAINT "ZohoMailboxThread_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES "communications_zoho"."ZohoMailbox"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ZohoMessage_mailboxId_fkey' AND connamespace='communications_zoho'::regnamespace) THEN ALTER TABLE "communications_zoho"."ZohoMessage" ADD CONSTRAINT "ZohoMessage_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES "communications_zoho"."ZohoMailbox"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ZohoRecipient_messageId_fkey' AND connamespace='communications_zoho'::regnamespace) THEN ALTER TABLE "communications_zoho"."ZohoRecipient" ADD CONSTRAINT "ZohoRecipient_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "communications_zoho"."ZohoMessage"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='WhatsAppPhoneNumber_businessAccountId_fkey' AND connamespace='communications_whatsapp'::regnamespace) THEN ALTER TABLE "communications_whatsapp"."WhatsAppPhoneNumber" ADD CONSTRAINT "WhatsAppPhoneNumber_businessAccountId_fkey" FOREIGN KEY ("businessAccountId") REFERENCES "communications_whatsapp"."WhatsAppBusinessAccount"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='WhatsAppTemplateRevision_templateId_fkey' AND connamespace='communications_whatsapp'::regnamespace) THEN ALTER TABLE "communications_whatsapp"."WhatsAppTemplateRevision" ADD CONSTRAINT "WhatsAppTemplateRevision_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "communications_whatsapp"."WhatsAppTemplate"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='WhatsAppDeliveryReceipt_messageId_fkey' AND connamespace='communications_whatsapp'::regnamespace) THEN ALTER TABLE "communications_whatsapp"."WhatsAppDeliveryReceipt" ADD CONSTRAINT "WhatsAppDeliveryReceipt_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "communications_whatsapp"."WhatsAppMessage"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='MetaPostInsightSnapshot_postId_fkey' AND connamespace='communications_meta'::regnamespace) THEN ALTER TABLE "communications_meta"."MetaPostInsightSnapshot" ADD CONSTRAINT "MetaPostInsightSnapshot_postId_fkey" FOREIGN KEY ("postId") REFERENCES "communications_meta"."MetaPost"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='TelegramChat_botId_fkey' AND connamespace='communications_telegram'::regnamespace) THEN ALTER TABLE "communications_telegram"."TelegramChat" ADD CONSTRAINT "TelegramChat_botId_fkey" FOREIGN KEY ("botId") REFERENCES "communications_telegram"."TelegramBot"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='TelegramMessage_botId_fkey' AND connamespace='communications_telegram'::regnamespace) THEN ALTER TABLE "communications_telegram"."TelegramMessage" ADD CONSTRAINT "TelegramMessage_botId_fkey" FOREIGN KEY ("botId") REFERENCES "communications_telegram"."TelegramBot"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='TelegramUpdateReceipt_botId_fkey' AND connamespace='communications_telegram'::regnamespace) THEN ALTER TABLE "communications_telegram"."TelegramUpdateReceipt" ADD CONSTRAINT "TelegramUpdateReceipt_botId_fkey" FOREIGN KEY ("botId") REFERENCES "communications_telegram"."TelegramBot"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='TemplateRevision_definitionId_fkey' AND connamespace='documents'::regnamespace) THEN ALTER TABLE "documents"."TemplateRevision" ADD CONSTRAINT "TemplateRevision_definitionId_fkey" FOREIGN KEY ("definitionId") REFERENCES "documents"."TemplateDefinition"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='TemplateVariable_definitionId_fkey' AND connamespace='documents'::regnamespace) THEN ALTER TABLE "documents"."TemplateVariable" ADD CONSTRAINT "TemplateVariable_definitionId_fkey" FOREIGN KEY ("definitionId") REFERENCES "documents"."TemplateDefinition"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='OutboxAttempt_jobId_fkey' AND connamespace='system'::regnamespace) THEN ALTER TABLE "system"."OutboxAttempt" ADD CONSTRAINT "OutboxAttempt_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "system"."OutboxJob"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='GeneratedDocument_blobObjectId_fkey' AND connamespace='documents'::regnamespace) THEN ALTER TABLE "documents"."GeneratedDocument" ADD CONSTRAINT "GeneratedDocument_blobObjectId_fkey" FOREIGN KEY ("blobObjectId") REFERENCES "storage"."BlobObject"("id") ON DELETE SET NULL; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='GeneratedDocument_templateRevisionId_fkey' AND connamespace='documents'::regnamespace) THEN ALTER TABLE "documents"."GeneratedDocument" ADD CONSTRAINT "GeneratedDocument_templateRevisionId_fkey" FOREIGN KEY ("templateRevisionId") REFERENCES "documents"."TemplateRevision"("id") ON DELETE SET NULL; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='TemplatePackageTransfer_blobObjectId_fkey' AND connamespace='documents'::regnamespace) THEN ALTER TABLE "documents"."TemplatePackageTransfer" ADD CONSTRAINT "TemplatePackageTransfer_blobObjectId_fkey" FOREIGN KEY ("blobObjectId") REFERENCES "storage"."BlobObject"("id") ON DELETE SET NULL; END IF;
END $$;

DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ZohoMailbox_connectionId_fkey' AND connamespace='communications_zoho'::regnamespace) THEN ALTER TABLE communications_zoho."ZohoMailbox" ADD CONSTRAINT "ZohoMailbox_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES system."ProviderConnection"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ZohoProtocolConfiguration_mailboxId_fkey' AND connamespace='communications_zoho'::regnamespace) THEN ALTER TABLE communications_zoho."ZohoProtocolConfiguration" ADD CONSTRAINT "ZohoProtocolConfiguration_mailboxId_fkey" FOREIGN KEY ("mailboxId") REFERENCES communications_zoho."ZohoMailbox"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='ZohoMessage_folderId_fkey' AND connamespace='communications_zoho'::regnamespace) THEN ALTER TABLE communications_zoho."ZohoMessage" ADD CONSTRAINT "ZohoMessage_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES communications_zoho."ZohoMailboxFolder"("id") ON DELETE SET NULL; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='WhatsAppBusinessAccount_connectionId_fkey' AND connamespace='communications_whatsapp'::regnamespace) THEN ALTER TABLE communications_whatsapp."WhatsAppBusinessAccount" ADD CONSTRAINT "WhatsAppBusinessAccount_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES system."ProviderConnection"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='WhatsAppMessage_phoneNumberId_fkey' AND connamespace='communications_whatsapp'::regnamespace) THEN ALTER TABLE communications_whatsapp."WhatsAppMessage" ADD CONSTRAINT "WhatsAppMessage_phoneNumberId_fkey" FOREIGN KEY ("phoneNumberId") REFERENCES communications_whatsapp."WhatsAppPhoneNumber"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='WhatsAppMessage_templateRevisionId_fkey' AND connamespace='communications_whatsapp'::regnamespace) THEN ALTER TABLE communications_whatsapp."WhatsAppMessage" ADD CONSTRAINT "WhatsAppMessage_templateRevisionId_fkey" FOREIGN KEY ("templateRevisionId") REFERENCES communications_whatsapp."WhatsAppTemplateRevision"("id") ON DELETE SET NULL; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='WhatsAppMessageMedia_messageId_fkey' AND connamespace='communications_whatsapp'::regnamespace) THEN ALTER TABLE communications_whatsapp."WhatsAppMessageMedia" ADD CONSTRAINT "WhatsAppMessageMedia_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES communications_whatsapp."WhatsAppMessage"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='WhatsAppMessageMedia_blobObjectId_fkey' AND connamespace='communications_whatsapp'::regnamespace) THEN ALTER TABLE communications_whatsapp."WhatsAppMessageMedia" ADD CONSTRAINT "WhatsAppMessageMedia_blobObjectId_fkey" FOREIGN KEY ("blobObjectId") REFERENCES storage."BlobObject"("id") ON DELETE SET NULL; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='MetaFacebookPage_connectionId_fkey' AND connamespace='communications_meta'::regnamespace) THEN ALTER TABLE communications_meta."MetaFacebookPage" ADD CONSTRAINT "MetaFacebookPage_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES system."ProviderConnection"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='MetaInstagramAccount_connectionId_fkey' AND connamespace='communications_meta'::regnamespace) THEN ALTER TABLE communications_meta."MetaInstagramAccount" ADD CONSTRAINT "MetaInstagramAccount_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES system."ProviderConnection"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='MetaPost_pageId_fkey' AND connamespace='communications_meta'::regnamespace) THEN ALTER TABLE communications_meta."MetaPost" ADD CONSTRAINT "MetaPost_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES communications_meta."MetaFacebookPage"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='MetaPost_instagramAccountId_fkey' AND connamespace='communications_meta'::regnamespace) THEN ALTER TABLE communications_meta."MetaPost" ADD CONSTRAINT "MetaPost_instagramAccountId_fkey" FOREIGN KEY ("instagramAccountId") REFERENCES communications_meta."MetaInstagramAccount"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='MetaDirectMessage_connectionId_fkey' AND connamespace='communications_meta'::regnamespace) THEN ALTER TABLE communications_meta."MetaDirectMessage" ADD CONSTRAINT "MetaDirectMessage_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES system."ProviderConnection"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='MetaPublishingJob_postId_fkey' AND connamespace='communications_meta'::regnamespace) THEN ALTER TABLE communications_meta."MetaPublishingJob" ADD CONSTRAINT "MetaPublishingJob_postId_fkey" FOREIGN KEY ("postId") REFERENCES communications_meta."MetaPost"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='TelegramBot_connectionId_fkey' AND connamespace='communications_telegram'::regnamespace) THEN ALTER TABLE communications_telegram."TelegramBot" ADD CONSTRAINT "TelegramBot_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES system."ProviderConnection"("id") ON DELETE CASCADE; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PayPalCapture_orderId_fkey' AND connamespace='finance_paypal'::regnamespace) THEN ALTER TABLE finance_paypal."PayPalCapture" ADD CONSTRAINT "PayPalCapture_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES finance_paypal."PayPalOrder"("orderId") ON DELETE RESTRICT; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PayPalRefundRecord_captureId_fkey' AND connamespace='finance_paypal'::regnamespace) THEN ALTER TABLE finance_paypal."PayPalRefundRecord" ADD CONSTRAINT "PayPalRefundRecord_captureId_fkey" FOREIGN KEY ("captureId") REFERENCES finance_paypal."PayPalCapture"("captureId") ON DELETE RESTRICT; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PayPalDisputeRecord_captureId_fkey' AND connamespace='finance_paypal'::regnamespace) THEN ALTER TABLE finance_paypal."PayPalDisputeRecord" ADD CONSTRAINT "PayPalDisputeRecord_captureId_fkey" FOREIGN KEY ("captureId") REFERENCES finance_paypal."PayPalCapture"("captureId") ON DELETE SET NULL; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PayPalOrder_paymentId_fkey' AND connamespace='finance_paypal'::regnamespace) THEN ALTER TABLE finance_paypal."PayPalOrder" ADD CONSTRAINT "PayPalOrder_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES bookings."Payment"("id") ON DELETE SET NULL; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PayHeroCollection_paymentId_fkey' AND connamespace='finance_payhero'::regnamespace) THEN ALTER TABLE finance_payhero."PayHeroCollection" ADD CONSTRAINT "PayHeroCollection_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES bookings."Payment"("id") ON DELETE SET NULL; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PayHeroPayoutRecord_payoutId_fkey' AND connamespace='finance_payhero'::regnamespace) THEN ALTER TABLE finance_payhero."PayHeroPayoutRecord" ADD CONSTRAINT "PayHeroPayoutRecord_payoutId_fkey" FOREIGN KEY ("payoutId") REFERENCES finance."Payout"("id") ON DELETE SET NULL; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='DarajaStkRequest_paymentId_fkey' AND connamespace='finance_daraja'::regnamespace) THEN ALTER TABLE finance_daraja."DarajaStkRequest" ADD CONSTRAINT "DarajaStkRequest_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES bookings."Payment"("id") ON DELETE SET NULL; END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='DarajaDisbursement_paymentId_fkey' AND connamespace='finance_daraja'::regnamespace) THEN ALTER TABLE finance_daraja."DarajaDisbursement" ADD CONSTRAINT "DarajaDisbursement_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES bookings."Payment"("id") ON DELETE SET NULL; END IF;
 END $$;

DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='BlobObject_byteSize_nonnegative' AND connamespace='storage'::regnamespace) THEN ALTER TABLE storage."BlobObject" ADD CONSTRAINT "BlobObject_byteSize_nonnegative" CHECK ("byteSize" >= 0); END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='WhatsAppMessage_direction_valid' AND connamespace='communications_whatsapp'::regnamespace) THEN ALTER TABLE communications_whatsapp."WhatsAppMessage" ADD CONSTRAINT "WhatsAppMessage_direction_valid" CHECK ("direction" IN ('INBOUND','OUTBOUND')); END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='DarajaDisbursement_amount_positive' AND connamespace='finance_daraja'::regnamespace) THEN ALTER TABLE finance_daraja."DarajaDisbursement" ADD CONSTRAINT "DarajaDisbursement_amount_positive" CHECK ("amount" > 0); END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PayHeroCollection_amount_positive' AND connamespace='finance_payhero'::regnamespace) THEN ALTER TABLE finance_payhero."PayHeroCollection" ADD CONSTRAINT "PayHeroCollection_amount_positive" CHECK ("amount" > 0); END IF;
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='PayPalPayoutRecord_amount_positive' AND connamespace='finance_paypal'::regnamespace) THEN ALTER TABLE finance_paypal."PayPalPayoutRecord" ADD CONSTRAINT "PayPalPayoutRecord_amount_positive" CHECK ("amount" > 0); END IF;
END $$;

COMMIT;
