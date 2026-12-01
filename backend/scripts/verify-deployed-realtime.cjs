/**
 * Deployed-Vercel realtime smoke.
 *
 * Connects a WebSocket-only Socket.IO client to a deployed Vercel function
 * using a locally signed access token, joins a SUPER_ADMIN boardroom room and
 * waits for a `notification:new` event on the authenticated user's room.
 *
 * Trigger the agent sweep from another terminal while this script is waiting:
 *   npx vercel schedules invoke agent-runtime-sweep
 * The agent runner sends reports to SUPER_ADMIN/ADMIN recipients via
 * createNotification(), which publishes through the cross-process Redis bus.
 *
 * Usage:
 *   DEPLOY_URL=https://<deployment> USER_ID=<employee-uuid> \
 *     node scripts/verify-deployed-realtime.cjs
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const { io } = require('socket.io-client');
const { signAccessToken } = require('../dist/modules/identity/utils/token');

const url = process.env.DEPLOY_URL;
const userId = process.env.USER_ID;
if (!url || !userId) {
  console.error(JSON.stringify({ ok: false, error: 'DEPLOY_URL and USER_ID are required' }));
  process.exit(2);
}

const token = signAccessToken({ sub: userId, role: 'SUPER_ADMIN', type: 'employee' });
const socket = io(url.replace(/\/$/, ''), {
  path: '/api/socket-io/socket.io',
  transports: ['websocket'],
  auth: { token },
  reconnection: false,
  timeout: 10000,
});

const timeout = setTimeout(() => {
  console.error(JSON.stringify({ ok: false, error: 'timed out waiting for notification:new' }));
  socket.close();
  process.exitCode = 1;
}, 120000);

socket.once('connect_error', (err) => {
  clearTimeout(timeout);
  console.error(JSON.stringify({ ok: false, error: `connect_error: ${err.message}` }));
  socket.close();
  process.exitCode = 1;
});

socket.once('connect', () => {
  socket.emit('boardroom:join', { sessionId: `smoke-${Date.now()}` }, (ack) => {
    if (!ack?.ok) {
      clearTimeout(timeout);
      console.error(JSON.stringify({ ok: false, error: `boardroom join rejected: ${ack?.error || 'unknown'}` }));
      socket.close();
      process.exitCode = 1;
      return;
    }
    console.log(JSON.stringify({
      ok: true,
      stage: 'connected',
      checks: { deployedWebsocket: true, jwtHandshake: true, boardroomRoomJoin: true },
      waitingFor: 'notification:new',
    }));
  });
});

socket.on('notification:new', (payload) => {
  clearTimeout(timeout);
  console.log(JSON.stringify({
    ok: true,
    stage: 'event-received',
    checks: {
      deployedWebsocket: true,
      jwtHandshake: true,
      boardroomRoomJoin: true,
      crossProcessRedisFanout: true,
    },
    event: payload && typeof payload === 'object' ? Object.keys(payload) : typeof payload,
  }));
  socket.close();
});
