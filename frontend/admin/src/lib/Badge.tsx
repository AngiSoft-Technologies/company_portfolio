import type { ReactNode } from 'react';

/**
 * Status badge on semantic theme tokens (legible in light and dark). Colour
 * always ships with a leading dot + text, never colour alone.
 */
const TONES: Record<string, { fg: string; bg: string }> = {
  green: { fg: 'var(--success-fg)', bg: 'var(--success-bg)' },
  amber: { fg: 'var(--warning-fg)', bg: 'var(--warning-bg)' },
  red: { fg: 'var(--danger-fg)', bg: 'var(--danger-bg)' },
  blue: { fg: 'var(--info-fg)', bg: 'var(--info-bg)' },
  purple: { fg: 'var(--violet-fg)', bg: 'var(--violet-bg)' },
  slate: { fg: 'var(--neutral-fg)', bg: 'var(--neutral-bg)' },
};

export function statusTone(status?: unknown): string {
  const s = String(status ?? '').toLowerCase();
  if (/cancel|cancell|refund|fail|error|overdue|rejected|revoked|archived|lost|breach|expired|void|disput/.test(s)) return 'red';
  if (/closed|completed|resolved|paid|granted|done|success|succeeded|won|delivered|approved|accepted|published|matched|verified|present/.test(s)) return 'green';
  if (/contacted|progress|partial|review|pending|waiting|awaiting|draft|submitted|paused|sent|processing|on[_ -]?hold/.test(s)) return 'amber';
  if (/new|open|active|qualified|confirmed|planning|scheduled|proposal|negotiation|remote/.test(s)) return 'blue';
  return 'slate';
}

export function Badge({ tone, children, dot = true }: { tone?: string; children: ReactNode; dot?: boolean }) {
  const t = TONES[tone ?? statusTone(children)] ?? TONES.slate;
  const label = typeof children === 'string' ? children.replace(/[_]+/g, ' ') : children;
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium capitalize" style={{ color: t.fg, background: t.bg }}>
      {dot ? <span className="size-1.5 rounded-full" style={{ background: t.fg }} aria-hidden="true" /> : null}
      {label}
    </span>
  );
}
