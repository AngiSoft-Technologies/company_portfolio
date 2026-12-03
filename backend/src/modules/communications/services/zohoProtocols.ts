import tls from 'node:tls';
import { createInterface } from 'node:readline';
import type { Db } from '../../../db';
import { ts } from '../../../prisma/db';
import { getConfig } from '../../../shared/services/runtimeConfig';
import { ProviderConfigurationError } from './providerSecrets';
import { refreshZohoAccessToken } from './zohoMail';

type Protocol = 'IMAP' | 'POP3';
const protocolScopes: Record<Protocol, string> = {
  IMAP: 'ZOHOMAIL.PROTOCOL.IMAP',
  POP3: 'ZOHOMAIL.PROTOCOL.POP',
};

function endpoint(protocol: Protocol) {
  const host = String(getConfig(protocol === 'IMAP' ? 'ZOHO_IMAP_HOST' : 'ZOHO_POP3_HOST')).trim();
  const port = Number(getConfig(protocol === 'IMAP' ? 'ZOHO_IMAP_PORT' : 'ZOHO_POP3_PORT'));
  if (!/^[a-z0-9.-]+$/i.test(host) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ProviderConfigurationError(`Zoho ${protocol} TLS endpoint is invalid`);
  }
  return { host, port };
}

async function authenticate(protocol: Protocol, host: string, port: number, mailbox: string, token: string) {
  if (!/^[^\r\n\s<>]+@[^\r\n\s<>]+$/.test(mailbox)) throw new ProviderConfigurationError('Zoho mailbox address is invalid');
  const socket = tls.connect({ host, port, servername: host, rejectUnauthorized: true });
  socket.setTimeout(12_000, () => socket.destroy(new Error('Provider connection timed out')));
  const lines = createInterface({ input: socket, crlfDelay: Infinity });
  const iterator = lines[Symbol.asyncIterator]();
  const nextLine = async () => {
    const next = await iterator.next();
    if (next.done) throw new Error('Provider closed the connection');
    return next.value;
  };
  try {
    await new Promise<void>((resolve, reject) => {
      socket.once('secureConnect', resolve);
      socket.once('error', reject);
    });
    const greeting = await nextLine();
    const auth = Buffer.from(`user=${mailbox}\x01auth=Bearer ${token}\x01\x01`).toString('base64');
    if (protocol === 'IMAP') {
      if (!/^\* OK\b/i.test(greeting)) throw new Error('Provider did not return a valid IMAP greeting');
      socket.write('A001 AUTHENTICATE XOAUTH2\r\n');
      let challengeReceived = false;
      for (let count = 0; count < 100; count += 1) {
        const line = await nextLine();
        if (line.startsWith('+')) {
          if (challengeReceived) { socket.write('\r\n'); continue; }
          challengeReceived = true;
          socket.write(`${auth}\r\n`);
          continue;
        }
        if (/^A001 OK\b/i.test(line)) return true;
        if (/^A001 (NO|BAD)\b/i.test(line)) throw new Error('Zoho rejected IMAP OAuth authentication');
      }
      throw new Error('Zoho IMAP authentication response was incomplete');
    }
    if (!/^\+OK\b/i.test(greeting)) throw new Error('Provider did not return a valid POP3 greeting');
    socket.write('AUTH XOAUTH2\r\n');
    const challenge = await nextLine();
    if (!/^\+\s*(?:Ready for additional text)?$/i.test(challenge.trim())) throw new Error('Zoho did not accept the POP3 OAuth mechanism');
    socket.write(`${auth}\r\n`);
    const response = await nextLine();
    if (!/^\+OK\b/i.test(response)) throw new Error('Zoho rejected POP3 OAuth authentication');
    return true;
  } finally {
    lines.close();
    socket.end();
    socket.destroy();
  }
}

export async function probeZohoProtocols(prisma: Db, input: { accountId: string; actorId?: string | null }) {
  const account = await prisma.orm.communications.CommunicationAccount.where({ id: input.accountId } as any).first().catch(() => null) as any;
  if (!account || String(account.provider).toUpperCase() !== 'ZOHO_MAIL') throw new ProviderConfigurationError('Zoho mail account not found');
  const connection = await prisma.orm.system.ProviderConnection.where({ id: account.connectionId } as any).first().catch(() => null) as any;
  if (!connection) throw new ProviderConfigurationError('Zoho provider connection not found');
  const scope = String(connection.config?.zohoScope ?? '');
  const result: Record<Protocol, { configured: boolean; reachable: boolean; detail: string }> = {
    IMAP: { configured: false, reachable: false, detail: 'Protocol check not run' },
    POP3: { configured: false, reachable: false, detail: 'Protocol check not run' },
  };
  for (const protocol of ['IMAP', 'POP3'] as const) {
    if (!scope.split(/[ ,]+/).includes(protocolScopes[protocol])) {
      result[protocol] = { configured: false, reachable: false, detail: `Reconnect Zoho and grant ${protocol} access` };
      continue;
    }
    try {
      const { host, port } = endpoint(protocol);
      const token = await refreshZohoAccessToken(prisma, String(connection.id), input.actorId);
      await authenticate(protocol, host, port, String(account.address ?? ''), token);
      result[protocol] = { configured: true, reachable: true, detail: 'TLS and OAuth authentication succeeded' };
    } catch (error) {
      result[protocol] = {
        configured: true,
        reachable: false,
        detail: error instanceof Error ? error.message.slice(0, 180) : 'Protocol authentication failed',
      };
    }
  }
  await prisma.orm.system.ProviderConnection.where({ id: connection.id }).update({
    config: { ...(connection.config ?? {}), protocolStatus: { checkedAt: new Date().toISOString(), ...result } } as any,
    updatedAt: ts(),
  } as any);
  return { accountId: account.id, address: account.address, protocols: result };
}
