import { useState } from 'react';
import { Card, EmptyState, PageHeader, Spinner, Table, Tabs, type Column } from '@/components';
import { Badge } from '@/lib/Badge';
import { formatDateTime } from '@/lib/format';
import { columnsFrom, listFrom, num, recordFrom, useResource, type ApiRow } from '../shared/data';

type Channel = 'zoho' | 'whatsapp' | 'meta' | 'telegram';

type ChannelConfig = {
  id: Channel;
  label: string;
  title: string;
  subtitle: string;
  sections: { id: string; label: string; keys: string[]; preferred: { key: string; header: string }[] }[];
};

const CHANNELS: ChannelConfig[] = [
  {
    id: 'zoho',
    label: 'Zoho Mail',
    title: 'Zoho Mail workspace',
    subtitle: 'Mailboxes and their synced messages.',
    sections: [
      {
        id: 'mailboxes',
        label: 'Mailboxes',
        keys: ['mailboxes'],
        preferred: [
          { key: 'name', header: 'Mailbox' },
          { key: 'address', header: 'Address' },
          { key: 'unreadCount', header: 'Unread' },
          { key: 'totalCount', header: 'Total' },
          { key: 'lastSyncAt', header: 'Last sync' },
        ],
      },
    ],
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    title: 'WhatsApp workspace',
    subtitle: 'Business accounts and the phone numbers attached to them.',
    sections: [
      {
        id: 'accounts',
        label: 'Accounts',
        keys: ['accounts'],
        preferred: [
          { key: 'displayName', header: 'Account' },
          { key: 'wabaId', header: 'Business account' },
          { key: 'status', header: 'Status' },
          { key: 'phoneCount', header: 'Numbers' },
        ],
      },
      {
        id: 'phones',
        label: 'Phone numbers',
        keys: ['phones'],
        preferred: [
          { key: 'displayPhoneNumber', header: 'Number' },
          { key: 'verifiedName', header: 'Verified name' },
          { key: 'qualityRating', header: 'Quality' },
          { key: 'status', header: 'Status' },
        ],
      },
    ],
  },
  {
    id: 'meta',
    label: 'Meta',
    title: 'Meta workspace',
    subtitle: 'Facebook pages and Instagram business accounts available for messaging.',
    sections: [
      {
        id: 'pages',
        label: 'Pages',
        keys: ['pages'],
        preferred: [
          { key: 'name', header: 'Page' },
          { key: 'category', header: 'Category' },
          { key: 'followersCount', header: 'Followers' },
          { key: 'isConnected', header: 'Connected' },
        ],
      },
      {
        id: 'instagram',
        label: 'Instagram accounts',
        keys: ['instagramAccounts', 'accounts'],
        preferred: [
          { key: 'username', header: 'Username' },
          { key: 'name', header: 'Name' },
          { key: 'followersCount', header: 'Followers' },
          { key: 'isConnected', header: 'Connected' },
        ],
      },
    ],
  },
  {
    id: 'telegram',
    label: 'Telegram',
    title: 'Telegram workspace',
    subtitle: 'Bots registered with the Telegram Bot API and their chat scopes.',
    sections: [
      {
        id: 'bots',
        label: 'Bots',
        keys: ['bots'],
        preferred: [
          { key: 'username', header: 'Bot' },
          { key: 'name', header: 'Name' },
          { key: 'canJoinGroups', header: 'Joins groups' },
          { key: 'isConnected', header: 'Connected' },
        ],
      },
    ],
  },
];

const WORKSPACE_PATHS: Record<Channel, string> = {
  zoho: '/admin/communications/workspaces/zoho/mailboxes',
  whatsapp: '/admin/communications/workspaces/whatsapp/phones',
  meta: '/admin/communications/workspaces/meta/pages',
  telegram: '/admin/communications/workspaces/telegram/bots',
};

function rowId(row: ApiRow, index: number): string | number {
  return (row.id ?? row.uuid ?? index) as string | number;
}

function toTableColumns(section: ChannelConfig['sections'][number], rows: ApiRow[]): Column<ApiRow>[] {
  const dateKeys = /At$|at$|Date$/;
  return columnsFrom(rows, section.preferred).map((column) => ({
    key: column.key,
    header: column.header,
    sortable: true,
    render: (row: ApiRow) => {
      const value = row[column.key];
      if (dateKeys.test(column.key)) return formatDateTime(value);
      if (typeof value === 'boolean') return <Badge tone={value ? 'green' : 'slate'}>{value ? 'Yes' : 'No'}</Badge>;
      if (typeof value === 'number') return num(value);
      return value === undefined || value === null || value === '' ? '—' : String(value);
    },
  }));
}

function ChannelView({ channel }: { channel: Channel }) {
  const config = CHANNELS.find((entry) => entry.id === channel) ?? CHANNELS[0];
  const [sectionId, setSectionId] = useState(config.sections[0].id);
  const workspace = useResource<ApiRow>(WORKSPACE_PATHS[channel]);
  const payload = recordFrom(workspace.data);
  const section = config.sections.find((entry) => entry.id === sectionId) ?? config.sections[0];
  const rows = listFrom(payload, ...section.keys).map((row, index) => ({ ...row, id: rowId(row, index) }));

  return (
    <div className="space-y-4">
      {workspace.error ? <Card className="border-[var(--danger-border)] text-sm">{workspace.error}</Card> : null}
      <Tabs<string>
        value={sectionId}
        onChange={setSectionId}
        tabs={config.sections.map((entry) => ({
          id: entry.id,
          label: entry.label,
          count: listFrom(payload, ...entry.keys).length,
        }))}
      />
      <Card>
        <h2 className="font-semibold">{section.label}</h2>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Records discovered on the connected channel. Connect or reconnect an account from Communications Accounts.
        </p>
        <div className="mt-3">
          {workspace.loading && rows.length === 0 ? (
            <Spinner />
          ) : rows.length === 0 ? (
            <EmptyState
              title={`No ${section.label.toLowerCase()} available`}
              description="The channel either has no connected account or the provider returned nothing. Check Communications Connections for the account state."
            />
          ) : (
            <Table columns={toTableColumns(section, rows)} rows={rows} />
          )}
        </div>
      </Card>
    </div>
  );
}

/** Live provider workspaces for the communication channels. */
export default function ProviderWorkspaces() {
  const [channel, setChannel] = useState<Channel>('zoho');
  const config = CHANNELS.find((entry) => entry.id === channel) ?? CHANNELS[0];

  return (
    <div className="space-y-6">
      <PageHeader title="Provider workspaces" subtitle="Direct views of what each provider returns: mailboxes, phone numbers, pages and bots." />
      <Tabs<Channel>
        value={channel}
        onChange={setChannel}
        tabs={CHANNELS.map((entry) => ({ id: entry.id, label: entry.label }))}
      />
      <div>
        <h1 className="text-lg font-semibold">{config.title}</h1>
        <p className="text-sm text-[var(--text-muted)]">{config.subtitle}</p>
      </div>
      <ChannelView key={channel} channel={channel} />
    </div>
  );
}