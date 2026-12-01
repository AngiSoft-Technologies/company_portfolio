import type { IconType } from 'react-icons';
import { SiWhatsapp, SiTelegram, SiFacebook, SiInstagram, SiTiktok, SiZoho, SiGmail, SiMeta, SiPaypal, SiVisa, SiMastercard, SiStripe } from 'react-icons/si';
import { LuMail, LuSmartphone, LuLandmark, LuCreditCard, LuGlobe, LuMessageCircle, LuWallet } from 'react-icons/lu';

/**
 * Real brand marks for channels and payment providers (Simple Icons), with
 * Lucide fallbacks for rails that have no public mark. Colours are the
 * brands' own, used only on the mark itself.
 */
const BRANDS: Record<string, { icon: IconType; color: string; label: string }> = {
  whatsapp: { icon: SiWhatsapp, color: '#25D366', label: 'WhatsApp' },
  telegram: { icon: SiTelegram, color: '#26A5E4', label: 'Telegram' },
  facebook: { icon: SiFacebook, color: '#0866FF', label: 'Facebook' },
  instagram: { icon: SiInstagram, color: '#E4405F', label: 'Instagram' },
  tiktok: { icon: SiTiktok, color: 'currentColor', label: 'TikTok' },
  meta: { icon: SiMeta, color: '#0467DF', label: 'Meta' },
  zoho: { icon: SiZoho, color: '#E42527', label: 'Zoho Mail' },
  gmail: { icon: SiGmail, color: '#EA4335', label: 'Gmail' },
  email: { icon: LuMail, color: 'var(--info-fg)', label: 'Email' },
  paypal: { icon: SiPaypal, color: '#009CDE', label: 'PayPal' },
  visa: { icon: SiVisa, color: '#1A1F71', label: 'Visa' },
  mastercard: { icon: SiMastercard, color: '#EB001B', label: 'Mastercard' },
  stripe: { icon: SiStripe, color: '#635BFF', label: 'Stripe' },
  mpesa: { icon: LuSmartphone, color: '#43A047', label: 'M-Pesa' },
  payhero: { icon: LuWallet, color: '#0875FF', label: 'PayHero' },
  paystack: { icon: LuCreditCard, color: '#0BA4DB', label: 'Paystack' },
  pesaflow: { icon: LuLandmark, color: '#7C3AED', label: 'PesaFlow' },
  bank: { icon: LuLandmark, color: 'var(--text-secondary)', label: 'Bank' },
  card: { icon: LuCreditCard, color: 'var(--text-secondary)', label: 'Card' },
  web: { icon: LuGlobe, color: 'var(--text-secondary)', label: 'Website' },
  chat: { icon: LuMessageCircle, color: 'var(--info-fg)', label: 'Chat' },
};

export function brandOf(key: unknown) {
  const k = String(key ?? '').toLowerCase().replace(/[^a-z]/g, '');
  const hit = Object.keys(BRANDS).find((b) => k === b || k.includes(b));
  return hit ? BRANDS[hit] : null;
}

export function BrandIcon({ name, size = 18, className = '' }: { name: unknown; size?: number; className?: string }) {
  const b = brandOf(name) ?? BRANDS.chat;
  const Icon = b.icon;
  return <Icon className={className} style={{ width: size, height: size, color: b.color }} aria-label={b.label} role="img" />;
}

/** Icon tile + label, e.g. channel cards. */
export function BrandTile({ name, label }: { name: unknown; label?: string }) {
  const b = brandOf(name);
  return (
    <span className="inline-flex min-w-0 items-center gap-2.5">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)]">
        <BrandIcon name={name} />
      </span>
      <span className="truncate text-sm font-medium">{label ?? b?.label ?? String(name ?? '')}</span>
    </span>
  );
}
