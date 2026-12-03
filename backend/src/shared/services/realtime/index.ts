import type Redis from 'ioredis';
import { Server } from 'socket.io';
import type { Server as HttpServer } from 'http';
import { verifyAccessToken } from '../../../modules/identity/utils/token';
import prisma from '../../../db';
import { getRedisUrl, createRedisClient } from '../redis';

/**
 * Realtime layer (Socket.IO) — attached either to the Express HTTP server
 * (Fly/local) or to a dedicated Vercel Function (Socket.IO WebSocket endpoint).
 *
 * Rooms:
 *   user:<id>     — authenticated user (JWT `sub`). Personal events.
 *   staff         — every authenticated staff/admin socket. Booking/ops events.
 *   booking:<id>  — authorized watchers of one booking (customer or staff).
 *   boardroom:<id> — SUPER_ADMIN sockets watching one AI boardroom session.
 *
 * Auth model:
 *   - Client passes the access token in `auth.token` on the handshake
 *     (same in-memory token the frontend already keeps; never stored).
 *   - Token optional: anonymous sockets (public booking tracking page) can
 *     still join a booking room AFTER proving knowledge of
 *     publicReference + trackingToken (or staff role + id).
 *   - Everything fails closed: bad token → socket rejected; unauthorized
 *     `booking:join` → ack error, room not joined.
 *
 * Delivery model:
 *   API Functions and Socket.IO Functions are separate processes on Vercel.
 *   Every emit is published to Redis; each Socket.IO process subscribes and
 *   emits only to its own connected sockets. This crosses process/instance
 *   boundaries without the duplicate fan-out a shared Socket.IO adapter would
 *   cause when several instances receive the same published event.
 */

let io: Server | null = null;
let eventPublisher: Redis | null = null;
let eventSubscriber: Redis | null = null;

const STAFF_ROLES = ['ADMIN', 'SUPER_ADMIN', 'MARKETING', 'MANAGER', 'DEVELOPER'];
const REALTIME_CHANNEL = 'angisoft:realtime:events';

interface RealtimeEnvelope {
  room: string;
  event: string;
  payload: unknown;
}

function publisher(): Redis | null {
  if (!getRedisUrl()) return null;
  if (eventPublisher) return eventPublisher;
  try {
    eventPublisher = createRedisClient();
    return eventPublisher;
  } catch (err) {
    console.warn('⚠️ Realtime event publisher unavailable:', (err as any)?.message || err);
    return null;
  }
}

function emitLocal(envelope: RealtimeEnvelope): void {
  io?.to(envelope.room).emit(envelope.event, envelope.payload);
}

function publishRealtimeEvent(room: string, event: string, payload: unknown): void {
  const envelope: RealtimeEnvelope = { room, event, payload };
  const client = publisher();
  if (!client) {
    emitLocal(envelope);
    return;
  }
  void client.publish(REALTIME_CHANNEL, JSON.stringify(envelope)).catch((err: unknown) => {
    // A Redis outage must degrade realtime, never break the API request.
    console.warn('⚠️ Realtime event publish failed:', (err as any)?.message || err);
  });
}

/** Subscribe this process to events emitted by API Functions and other instances. */
export function startRealtimeEventConsumer(): void {
  if (eventSubscriber || !getRedisUrl()) return;
  try {
    const client = createRedisClient();
    eventSubscriber = client;
    client.on('message', (channel: string, message: string) => {
      if (channel !== REALTIME_CHANNEL) return;
      try {
        const envelope = JSON.parse(message) as RealtimeEnvelope;
        if (typeof envelope?.room === 'string' && typeof envelope?.event === 'string') {
          emitLocal(envelope);
        }
      } catch (err) {
        console.warn('⚠️ Realtime event decode failed:', (err as any)?.message || err);
      }
    });
    void client.subscribe(REALTIME_CHANNEL).catch((err: unknown) => {
      console.warn('⚠️ Realtime event subscribe failed:', (err as any)?.message || err);
    });
  } catch (err) {
    console.warn('⚠️ Realtime event consumer unavailable:', (err as any)?.message || err);
  }
}

export function initRealtime(server: HttpServer, origins: string[]): Server {
  if (io) return io;

  io = new Server(server, {
    path: '/socket.io',
    cors: { origin: origins, credentials: true },
  });

  // Cross-process delivery. In-process (no REDIS_URL) publish falls back to
  // emitLocal, so local dev and mocked tests keep working unchanged.
  startRealtimeEventConsumer();

  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token || typeof token !== 'string') {
      socket.data.auth = null;
      return next();
    }
    try {
      const payload: any = verifyAccessToken(token);
      if (!payload?.sub) throw new Error('missing sub');
      socket.data.auth = { sub: String(payload.sub), role: payload.role ? String(payload.role) : undefined };
      return next();
    } catch {
      return next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const auth = socket.data.auth as { sub: string; role?: string } | null;

    if (auth?.sub) {
      socket.join(`user:${auth.sub}`);
      if (auth.role && STAFF_ROLES.includes(auth.role)) {
        socket.join('staff');
      }
    }

    socket.on('boardroom:join', (payload: any, ack?: (res: { ok: boolean; error?: string }) => void) => {
      const done = (res: { ok: boolean; error?: string }) => {
        if (typeof ack === 'function') ack(res);
      };
      const sessionId = payload?.sessionId;
      if (auth?.role !== 'SUPER_ADMIN') return done({ ok: false, error: 'forbidden' });
      if (typeof sessionId !== 'string' || !/^[A-Za-z0-9_-]{6,100}$/.test(sessionId)) {
        return done({ ok: false, error: 'invalid_payload' });
      }
      socket.join(`boardroom:${sessionId}`);
      return done({ ok: true });
    });

    socket.on('boardroom:leave', (payload: any) => {
      const sessionId = payload?.sessionId;
      if (typeof sessionId === 'string') socket.leave(`boardroom:${sessionId}`);
    });

    socket.on('booking:join', async (payload: any, ack?: (res: { ok: boolean; error?: string }) => void) => {
      const done = (res: { ok: boolean; error?: string }) => {
        if (typeof ack === 'function') ack(res);
      };
      try {
        const bookingId: string | undefined = payload?.bookingId;
        const reference: string | undefined = payload?.reference;
        const token: string | undefined = payload?.token;

        let booking: { id: string; assignedToId?: string | null } | null = null;

        if (bookingId && typeof bookingId === 'string') {
          if (!auth?.role) return done({ ok: false, error: 'authenticated_only' });
          booking = await prisma.orm.bookings.Booking
            .where({ id: bookingId })
            .select('id', 'assignedToId')
            .first();
          if (!booking) return done({ ok: false, error: 'not_found' });
          const canManageAll = ['ADMIN', 'SUPER_ADMIN', 'MARKETING', 'MANAGER'].includes(auth.role);
          if (!canManageAll && booking.assignedToId !== auth.sub) {
            return done({ ok: false, error: 'forbidden' });
          }
        } else if (typeof reference === 'string' && typeof token === 'string') {
          // Anonymous customer proves knowledge of the tracking token.
          booking = await prisma.orm.bookings.Booking
            .where({ publicReference: reference, trackingToken: token })
            .select('id')
            .first();
          if (!booking) return done({ ok: false, error: 'not_found' });
        } else {
          return done({ ok: false, error: 'invalid_payload' });
        }

        socket.join(`booking:${booking.id}`);
        return done({ ok: true });
      } catch (err) {
        console.error('booking:join error', (err as any)?.message || err);
        return done({ ok: false, error: 'error' });
      }
    });

    socket.on('booking:leave', (payload: any) => {
      const bookingId = payload?.bookingId;
      if (bookingId) socket.leave(`booking:${bookingId}`);
    });
  });

  return io;
}

export function getIO(): Server | null {
  return io;
}

export function emitToUser(userId: string, event: string, payload: unknown): void {
  publishRealtimeEvent(`user:${userId}`, event, payload);
}

export function emitToStaff(event: string, payload: unknown): void {
  publishRealtimeEvent('staff', event, payload);
}

export function emitToBooking(bookingId: string, event: string, payload: unknown): void {
  publishRealtimeEvent(`booking:${bookingId}`, event, payload);
}

/** Boardroom content is private — emit only to the session room, never staff. */
export function emitToBoardroom(sessionId: string, event: string, payload: unknown): void {
  publishRealtimeEvent(`boardroom:${sessionId}`, event, payload);
}

export function closeRealtime(): void {
  io?.close();
  io = null;
  void eventPublisher?.quit().catch(() => undefined);
  void eventSubscriber?.quit().catch(() => undefined);
  eventPublisher = null;
  eventSubscriber = null;
}
