import { Router } from 'express';
import type { Db } from '../../../db';
import { requireAuth } from '../../../shared/middleware/auth';
import { requireAccess } from '../../../shared/middleware/roles';
import { route } from './helpers';

const VIEW_ROLES = ['ADMIN', 'MANAGER', 'SUPER_ADMIN'];
const LIMIT = 200;

function publicRows(rows: any[], fields: string[]) {
  return rows.map((row) => Object.fromEntries(fields.filter((field) => field in row).map((field) => [field, row[field]])));
}

/** Provider-owned finance records. Raw provider payloads and credentials are never returned. */
export default function financeProviderWorkspacesRouter(prisma: Db) {
  const router = Router();
  router.use(requireAuth, requireAccess('finance.transactions.view', VIEW_ROLES));

  router.get('/paypal', route(async (_req, res) => {
    const [orders, captures, refunds, payouts, disputes, receipts] = await Promise.all([
      prisma.orm.finance_paypal.PayPalOrder.orderBy((row: any) => row.createdAt.desc()).limit(LIMIT).all(),
      prisma.orm.finance_paypal.PayPalCapture.orderBy((row: any) => row.createdAt.desc()).limit(LIMIT).all(),
      prisma.orm.finance_paypal.PayPalRefundRecord.orderBy((row: any) => row.createdAt.desc()).limit(LIMIT).all(),
      prisma.orm.finance_paypal.PayPalPayoutRecord.orderBy((row: any) => row.createdAt.desc()).limit(LIMIT).all(),
      prisma.orm.finance_paypal.PayPalDisputeRecord.orderBy((row: any) => row.openedAt.desc()).limit(LIMIT).all(),
      prisma.orm.finance_paypal.PayPalWebhookReceipt.orderBy((row: any) => row.receivedAt.desc()).limit(50).all(),
    ]);
    return res.json({
      provider: 'PAYPAL',
      orders: publicRows(orders, ['id', 'orderId', 'paymentId', 'status', 'currency', 'amount', 'requestId', 'createdAt', 'completedAt']),
      captures: publicRows(captures, ['id', 'captureId', 'invoiceId', 'amount', 'currency', 'sellerId', 'capturedAt', 'createdAt']),
      refunds: publicRows(refunds, ['id', 'refundId', 'captureId', 'amount', 'currency', 'status', 'reason', 'createdAt']),
      payouts: publicRows(payouts, ['id', 'payoutBatchId', 'payoutItemId', 'requestId', 'amount', 'currency', 'providerStatus', 'createdAt']),
      disputes: publicRows(disputes, ['id', 'disputeId', 'captureId', 'reason', 'status', 'amount', 'currency', 'openedAt']),
      receipts: publicRows(receipts, ['id', 'eventType', 'transmissionId', 'signatureValid', 'status', 'attempts', 'error', 'receivedAt', 'processedAt']),
    });
  }));

  router.get('/payhero', route(async (_req, res) => {
    const [collections, payouts, wallets, topUps, callbacks] = await Promise.all([
      prisma.orm.finance_payhero.PayHeroCollection.orderBy((row: any) => row.createdAt.desc()).limit(LIMIT).all(),
      prisma.orm.finance_payhero.PayHeroPayoutRecord.orderBy((row: any) => row.createdAt.desc()).limit(LIMIT).all(),
      prisma.orm.finance_payhero.PayHeroWalletSnapshot.orderBy((row: any) => row.createdAt.desc()).limit(50).all(),
      prisma.orm.finance_payhero.PayHeroWalletTopUp.orderBy((row: any) => row.createdAt.desc()).limit(LIMIT).all(),
      prisma.orm.finance_payhero.PayHeroCallback.orderBy((row: any) => row.receivedAt.desc()).limit(50).all(),
    ]);
    return res.json({
      provider: 'PAYHERO',
      collections: publicRows(collections, ['id', 'paymentId', 'externalReference', 'providerTransactionId', 'amount', 'currency', 'channelId', 'status', 'createdAt', 'completedAt']),
      payouts: publicRows(payouts, ['id', 'payoutId', 'externalReference', 'providerTransactionId', 'amount', 'currency', 'channelId', 'status', 'createdAt', 'completedAt']),
      wallets: publicRows(wallets, ['id', 'walletId', 'balance', 'currency', 'providerAsOf', 'createdAt']),
      topUps: publicRows(topUps, ['id', 'externalReference', 'providerTransactionId', 'amount', 'currency', 'status', 'createdAt', 'completedAt']),
      callbacks: publicRows(callbacks, ['id', 'externalEventId', 'signatureValid', 'status', 'attempts', 'error', 'receivedAt', 'processedAt']),
    });
  }));

  router.get('/daraja', route(async (_req, res) => {
    const [c2b, stk, disbursements, reversals, statusQueries, balanceQueries, registrations, callbacks] = await Promise.all([
      prisma.orm.finance_daraja.DarajaC2BReceipt.orderBy((row: any) => row.receivedAt.desc()).limit(LIMIT).all(),
      prisma.orm.finance_daraja.DarajaStkRequest.orderBy((row: any) => row.createdAt.desc()).limit(LIMIT).all(),
      prisma.orm.finance_daraja.DarajaDisbursement.orderBy((row: any) => row.createdAt.desc()).limit(LIMIT).all(),
      prisma.orm.finance_daraja.DarajaReversal.orderBy((row: any) => row.createdAt.desc()).limit(LIMIT).all(),
      prisma.orm.finance_daraja.DarajaStatusQuery.orderBy((row: any) => row.queriedAt.desc()).limit(LIMIT).all(),
      prisma.orm.finance_daraja.DarajaBalanceQuery.orderBy((row: any) => row.queriedAt.desc()).limit(50).all(),
      prisma.orm.finance_daraja.DarajaC2BRegistration.orderBy((row: any) => row.createdAt.desc()).limit(50).all(),
      prisma.orm.finance_daraja.DarajaCallback.orderBy((row: any) => row.receivedAt.desc()).limit(50).all(),
    ]);
    return res.json({
      provider: 'DARAJA',
      c2b: publicRows(c2b, ['id', 'receiptNumber', 'transactionType', 'transactionTime', 'amount', 'phoneNumber', 'accountReference', 'invoiceNumber', 'organizationShortcode', 'receivedAt']),
      stk: publicRows(stk, ['id', 'merchantRequestId', 'checkoutRequestId', 'phoneNumber', 'amount', 'accountReference', 'status', 'resultCode', 'resultDescription', 'createdAt', 'completedAt']),
      disbursements: publicRows(disbursements, ['id', 'originatorConversationId', 'conversationId', 'transactionId', 'phoneNumber', 'amount', 'commandId', 'status', 'resultCode', 'resultDescription', 'createdAt', 'completedAt']),
      reversals: publicRows(reversals, ['id', 'originatorConversationId', 'conversationId', 'transactionId', 'amount', 'status', 'resultCode', 'resultDescription', 'createdAt', 'completedAt']),
      statusQueries: publicRows(statusQueries, ['id', 'originatorConversationId', 'conversationId', 'transactionId', 'status', 'resultCode', 'resultDescription', 'queriedAt', 'completedAt']),
      balanceQueries: publicRows(balanceQueries, ['id', 'conversationId', 'status', 'resultCode', 'resultDescription', 'balanceText', 'queriedAt', 'completedAt']),
      registrations: publicRows(registrations, ['id', 'shortcode', 'responseType', 'confirmationUrl', 'validationUrl', 'status', 'createdAt']),
      callbacks: publicRows(callbacks, ['id', 'externalEventId', 'signatureValid', 'status', 'attempts', 'error', 'receivedAt', 'processedAt']),
    });
  }));
  return router;
}
