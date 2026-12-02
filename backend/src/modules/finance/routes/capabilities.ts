import { Router } from 'express';
import type { Db } from '../../../db';
import { requireAuth } from '../../../shared/middleware/auth';
import { requireAccess } from '../../../shared/middleware/roles';
import { listCapabilityMatrix, listPayHeroChannels } from '../services/capabilityMatrix';
import { route } from './helpers';
import { logAudit } from '../../../shared/services/audit';
import { getConfig } from '../../../shared/services/runtimeConfig';
import { getAccessToken as getPayPalToken, paypalEnvironment } from '../../billing/services/payments/paypalService';
import { listChannels as listPayHeroChannelsLive } from '../../billing/services/payments/payheroService';
import { getAccessToken as getMpesaToken } from '../../billing/services/payments/mpesaService';
import { getAccessToken as getDarajaToken, environment as darajaEnvironment } from '../../billing/services/payments/darajaPayouts';

const VIEW_ROLES = ['ADMIN', 'MANAGER', 'SUPER_ADMIN'];

export default function financeCapabilitiesRouter(_prisma?: Db) {
  const router = Router();
  router.use(requireAuth);

  router.get(['/', '/capabilities'], requireAccess('finance.connections.view', VIEW_ROLES), route(async (_req, res) => {
    return res.json({
      providers: listCapabilityMatrix(),
      payheroChannels: listPayHeroChannels(),
      policy: {
        international: 'PayPal is the default rail; settles in PAYPAL_CURRENCY and preserves original invoice currency/amount in metadata',
        eastAfrica: 'PayHero and Safaricom Daraja are the default rails for M-Pesa, Airtel, telcos, banks and wallets',
        legacy: 'Stripe and Paystack are legacy-only and never routed by the Finance Hub',
      },
    });
  }));

  router.post('/probe', requireAccess('finance.connections.view', VIEW_ROLES), route(async (req, res) => {
    const provider = String(req.body?.provider ?? '').trim().toUpperCase();
    const startedAt = Date.now();
    let environment = 'unknown';
    try {
      if (provider === 'PAYPAL') {
        environment = paypalEnvironment();
        await getPayPalToken();
      } else if (provider === 'PAYHERO') {
        environment = 'live';
        await listPayHeroChannelsLive(true);
      } else if (provider === 'MPESA') {
        environment = String(getConfig('MPESA_ENV') || 'sandbox').toLowerCase();
        await getMpesaToken();
      } else if (provider === 'DARAJA') {
        environment = darajaEnvironment();
        await getDarajaToken();
      } else {
        return res.status(400).json({ error: 'provider must be PAYPAL, PAYHERO, MPESA, or DARAJA' });
      }
      const result = { provider, environment, configured: true, reachable: true, latencyMs: Date.now() - startedAt, detail: 'Provider authentication succeeded' };
      await logAudit({ actorId: req.user?.sub, actorRole: req.user?.role as any, action: 'finance.provider.probe', entity: 'ProviderConnection', meta: { provider, environment, reachable: true, latencyMs: result.latencyMs } });
      return res.json(result);
    } catch (err) {
      // Provider bodies may include account identifiers or diagnostics; return
      // only a bounded error message and status, never tokens or raw bodies.
      const status = Number((err as any)?.status);
      const detail = err instanceof Error ? err.message.slice(0, 180) : 'Provider authentication failed';
      const configured = !/not configured|missing .*credential|credentials? .*required/i.test(detail);
      const result = { provider, environment, configured, reachable: false, latencyMs: Date.now() - startedAt, detail, providerStatus: Number.isInteger(status) ? status : null };
      await logAudit({ actorId: req.user?.sub, actorRole: req.user?.role as any, action: 'finance.provider.probe_failed', entity: 'ProviderConnection', meta: { provider, environment, providerStatus: result.providerStatus } });
      return res.status(200).json(result);
    }
  }));

  return router;
}
