import { useCallback, useEffect } from 'react';
import { io, type Socket } from 'socket.io-client';
import { getAccessToken, getClientAccessToken } from '@angisoft/api-client';

const IS_PROD = Boolean(import.meta.env.PROD);
const SOCKET_URL: string | undefined =
  (import.meta.env.VITE_SOCKET_URL as string) ||
  (IS_PROD ? 'https://api.angisoft.co.ke' : undefined);
// Vercel serves Socket.IO from a dedicated Function, so the protocol path is
// /api/socket-io/socket.io. Local development keeps the Vite proxy path.
const SOCKET_PATH =
  (import.meta.env.VITE_SOCKET_PATH as string) ||
  (IS_PROD ? '/api/socket-io/socket.io' : '/socket.io');
// Vercel Functions require a direct WebSocket upgrade; HTTP long-polling is not
// supported there. Polling remains available for local Fly/dev fallbacks.
const TRANSPORTS: string[] = IS_PROD ? ['websocket'] : ['websocket', 'polling'];

const JOIN_EVENTS = new Set(['booking:join', 'boardroom:join']);
const LEAVE_FOR_JOIN: Record<string, string> = {
  'booking:leave': 'booking:join',
  'boardroom:leave': 'boardroom:join',
};

interface PendingJoin {
  event: string;
  payload: unknown;
}

let socket: Socket | null = null;
let pendingJoins: PendingJoin[] = [];

function roomKey(value: unknown): string {
  try {
    return JSON.stringify(value ?? {});
  } catch {
    return String(value);
  }
}

function currentToken(): string | undefined {
  return getClientAccessToken() || getAccessToken() || undefined;
}

function getSocket(): Socket {
  if (socket) {
    const token = currentToken();
    if (token) socket.auth = { token };
    return socket;
  }
  const token = currentToken();
  socket = io(SOCKET_URL, {
    path: SOCKET_PATH,
    transports: TRANSPORTS,
    auth: token ? { token } : {},
    autoConnect: true,
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
  // Vercel Functions close WebSocket connections at max duration. Replay room
  // joins after each reconnect so boardroom/booking watchers keep their state.
  socket.on('connect', () => {
    const token = currentToken();
    if (token && socket) socket.auth = { token };
    for (const join of pendingJoins) socket?.emit(join.event, join.payload);
  });
  return socket;
}

export function useRealtime(): {
  subscribe: (event: string, handler: (...args: unknown[]) => void) => () => void;
  emit: (event: string, payload?: unknown, ack?: (...args: unknown[]) => void) => void;
  connected: () => boolean;
} {
  const subscribe = useCallback((event: string, handler: (...args: unknown[]) => void) => {
    const sock = getSocket();
    sock.on(event, handler as () => void);
    return () => sock.off(event, handler as () => void);
  }, []);

  const emit = useCallback((event: string, payload?: unknown, ack?: (...args: unknown[]) => void) => {
    const sock = getSocket();
    if (JOIN_EVENTS.has(event)) {
      const key = roomKey(payload);
      pendingJoins = pendingJoins.filter((join) => !(join.event === event && roomKey(join.payload) === key));
      pendingJoins.push({ event, payload });
    }
    const joinedEvent = LEAVE_FOR_JOIN[event];
    if (joinedEvent) {
      const key = roomKey(payload);
      pendingJoins = pendingJoins.filter((join) => !(join.event === joinedEvent && roomKey(join.payload) === key));
    }
    if (ack) sock.emit(event, payload, ack);
    else sock.emit(event, payload);
  }, []);

  const connected = useCallback(() => Boolean(socket?.connected), []);

  useEffect(() => {
    getSocket();
  }, []);

  return { subscribe, emit, connected };
}

export default useRealtime;
