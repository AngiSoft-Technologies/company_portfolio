import { useNavigate } from 'react-router-dom';
import { LuArrowRight } from 'react-icons/lu';
import { Button, Card, PageHeader, Table, StatCard } from '@/components';
import { BrandIcon, brandOf } from '@/components/brand';
import { DonutChart, BarsChart } from '@/components/charts';
import { LuUsers, LuMessagesSquare, LuMail, LuPlug, LuRefreshCw, LuInbox, LuSettings, LuChartPie, LuRadioTower, LuShieldCheck } from 'react-icons/lu';
import { Badge } from '@/lib/Badge';
import { formatDateTime } from '@/lib/format';
import {
  CapabilityBadge,
  ErrorNotice,
  ResourceState,
  capabilityState,
  countOf,
  displayName,
  listFrom,
  shortId,
  useResource,
  valueFrom,
  type ApiRow,
} from './shared';

const CHANNELS = [
  { key: 'EMAIL', label: 'Email', to: '/communications/email', keys: ['email', 'zoho', 'zohoMail'] },
  { key: 'WHATSAPP', label: 'WhatsApp', to: '/communications/whatsapp', keys: ['whatsapp', 'whatsappCloud'] },
  { key: 'TELEGRAM', label: 'Telegram', to: '/communications/telegram', keys: ['telegram'] },
  { key: 'FACEBOOK', label: 'Facebook', to: '/communications/social', keys: ['facebook', 'meta', 'metaFacebook'] },
  { key: 'INSTAGRAM', label: 'Instagram', to: '/communications/social', keys: ['instagram', 'metaInstagram'] },
  { key: 'TIKTOK', label: 'TikTok', to: '/communications/social', keys: ['tiktok'] },
];

/** Command-center landing page for every communications channel. */
export default function CommunicationsOverview() {
  const navigate = useNavigate();
  const { data, loading, error, reload } = useResource<ApiRow>('/admin/communications/overview');
  const overview = data ?? {};
  const capabilities = (valueFrom(overview, 'capabilities', {}) ?? {}) as ApiRow;
  const accounts = countOf(valueFrom(overview, 'accounts')) || listFrom(overview, 'accounts', 'communicationAccounts').length;
  const conversations = countOf(valueFrom(overview, 'conversations')) || listFrom(overview, 'conversations', 'recentConversations').length;
  const messages = countOf(valueFrom(overview, 'messages')) || listFrom(overview, 'messages', 'recentMessages').length;
  const connections = countOf(valueFrom(overview, 'connections')) || listFrom(overview, 'connections').length;
  const recent = listFrom(overview, 'recentConversations', 'conversations', 'recentActivity');
  const events = listFrom(overview, 'recentEvents', 'events', 'providerEvents');

  const metrics = [
    { label: 'Connected accounts', value: accounts, hint: 'Mailboxes and channels' },
    { label: 'Active conversations', value: conversations, hint: 'Across all channels' },
    { label: 'Messages', value: messages, hint: 'Stored in the unified inbox' },
    { label: 'Provider connections', value: connections, hint: 'Encrypted credentials' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Communications Overview"
        subtitle="Channel health, unified inbox activity and provider capability status in one place."
        actions={<Button variant="secondary" icon={LuRefreshCw} onClick={() => void reload()} loading={loading}>Refresh</Button>}
      />

      <ResourceState loading={loading} error={error} onRetry={() => void reload()}>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map((metric, i) => {
            const icons = [LuUsers, LuMessagesSquare, LuMail, LuPlug];
            return <StatCard key={metric.label} label={metric.label} value={Number(metric.value).toLocaleString('en-KE')} icon={icons[i]} hint={metric.hint} />;
          })}
        </div>

        <Card title="Channels" subtitle="Live status of every connected channel" icon={LuShieldCheck}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {CHANNELS.map((channel) => {
              const state = capabilityState(capabilities, channel.key, ...channel.keys);
              return (
                <button
                  key={channel.key}
                  type="button"
                  onClick={() => navigate(channel.to)}
                  className="flex min-h-14 items-center justify-between gap-2 rounded-lg border border-[var(--border)] px-3 py-2.5 text-left transition-colors hover:border-[var(--info-border)] hover:bg-[var(--surface-hover)]"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <span className="flex size-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)]">
                      <BrandIcon name={channel.key} />
                    </span>
                    <span className="text-sm font-medium">{channel.label}</span>
                  </span>
                  <CapabilityBadge label="" state={state} />
                </button>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-[var(--text-muted)]">
            Availability is read from deployed provider capabilities; unavailable channels stay visible but cannot send.
          </p>
        </Card>

        {recent.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Conversations by channel" subtitle="Recent conversations in the unified inbox" icon={LuChartPie}>
              <DonutChart
                height={200}
                centerLabel="conversations"
                data={Object.entries(recent.reduce<Record<string, number>>((acc, r) => {
                  const ch = String(r.channel ?? r.account?.channel ?? 'Other');
                  acc[ch] = (acc[ch] ?? 0) + 1;
                  return acc;
                }, {})).map(([label, value]) => ({ label: brandOf(label)?.label ?? label, value }))}
              />
            </Card>
            <Card title="Conversation status" subtitle="Where conversations stand" icon={LuMessagesSquare}>
              <BarsChart
                height={220}
                xKey="label"
                series={[{ key: 'value', name: 'Conversations' }]}
                data={Object.entries(recent.reduce<Record<string, number>>((acc, r) => {
                  const st = String(r.status ?? 'unknown').replace(/_/g, ' ').toLowerCase();
                  acc[st] = (acc[st] ?? 0) + 1;
                  return acc;
                }, {})).map(([label, value]) => ({ label: label.replace(/^\w/, (c) => c.toUpperCase()), value }))}
              />
            </Card>
          </div>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Recent conversations" icon={LuInbox} actions={null}>
            <div className="mb-3 flex items-center justify-end">
              <Button variant="ghost" onClick={() => navigate('/communications/inbox')} icon={LuArrowRight}>Open inbox</Button>
            </div>
            {recent.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--text-muted)]">No conversations yet.</p>
            ) : (
              <Table<ApiRow>
                columns={[
                  { key: 'contact', header: 'Contact', render: (row) => displayName(row.contact ?? row) },
                  { key: 'channel', header: 'Channel', render: (row) => <span className="inline-flex items-center gap-1.5"><BrandIcon name={row.channel ?? row.account?.channel} size={15} /> {brandOf(row.channel ?? row.account?.channel)?.label ?? String(row.channel ?? '—')}</span> },
                  { key: 'status', header: 'Status', render: (row) => <Badge>{String(row.status ?? '—')}</Badge> },
                  { key: 'lastMessageAt', header: 'Last activity', render: (row) => formatDateTime(row.lastMessageAt) },
                ]}
                rows={recent.slice(0, 8)}
                insights={false}
              />
            )}
          </Card>

          <Card title="Provider events" icon={LuRadioTower}>
            {events.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--text-muted)]">No provider events recorded.</p>
            ) : (
              <Table<ApiRow>
                columns={[
                  { key: 'type', header: 'Event', render: (row) => String(row.eventType ?? row.type ?? '—') },
                  { key: 'provider', header: 'Provider', render: (row) => String(row.provider ?? '—') },
                  { key: 'status', header: 'Status', render: (row) => <Badge>{String(row.status ?? '—')}</Badge> },
                  { key: 'id', header: 'ID', render: (row) => <span className="font-mono text-xs">{shortId(row.id)}</span> },
                ]}
                rows={events.slice(0, 8)}
                insights={false}
              />
            )}
          </Card>
        </div>

        <div className="flex flex-wrap gap-3">
          <Button icon={LuInbox} onClick={() => navigate('/communications/inbox')}>Unified Inbox</Button>
          <Button variant="secondary" icon={LuMail} onClick={() => navigate('/communications/email')}>Email</Button>
          <Button variant="secondary" icon={LuSettings} onClick={() => navigate('/communications/settings')}>Connections & access</Button>
          {valueFrom(overview, 'errors') ? <ErrorNotice error={String(valueFrom(overview, 'errors'))} /> : null}
        </div>
      </ResourceState>
    </div>
  );
}
