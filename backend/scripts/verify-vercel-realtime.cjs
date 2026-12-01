/**
 * Local proof for the Vercel realtime bridge.
 *
 * Starts a Socket.IO server in this process, connects a WebSocket-only client,
 * then emits an event from a SECOND process through Redis. Receiving the event
 * on the first process proves API Functions (separate processes) can reach
 * sockets on Vercel. It does not contact a deployed Vercel URL.
 *
 * Requires REDIS_URL and JWT_SECRET in backend/.env (or the environment).
 */

require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { io } = require('socket.io-client');
const { initRealtime, closeRealtime } = require('../dist/shared/services/realtime');
const { signAccessToken } = require('../dist/modules/identity/utils/token');

const USER_ID = `realtime-smoke-${Date.now()}`;
const SESSION_ID = `smoke${Date.now()}`;
const MARKER = `event-${Date.now()}`;

function fail(message) {
  console.error(JSON.stringify({ ok: false, error: message }));
  process.exitCode = 1;
}

async function main() {
  if (!process.env.REDIS_URL) throw new Error('REDIS_URL is required for the cross-process proof');

  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{"ok":true}');
  });
  initRealtime(server, ['http://localhost']);

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  // Give the Redis subscribe command time to complete before publishing from
  // the second process.
  await new Promise((resolve) => setTimeout(resolve, 750));

  const token = signAccessToken({ sub: USER_ID, role: 'SUPER_ADMIN', type: 'employee' });
  const socket = io(`http://127.0.0.1:${port}`, {
    transports: ['websocket'],
    path: '/socket.io',
    auth: { token },
    reconnection: false,
    timeout: 5000,
  });

  try {
    await new Promise((resolve, reject) => {
      socket.once('connect', resolve);
      socket.once('connect_error', reject);
      setTimeout(() => reject(new Error('socket connect timeout')), 5000);
    });

    const joinAck = await new Promise((resolve, reject) => {
      socket.emit('boardroom:join', { sessionId: SESSION_ID }, (response) => resolve(response));
      setTimeout(() => reject(new Error('boardroom join ack timeout')), 5000);
    });
    if (!joinAck?.ok) throw new Error(`boardroom join rejected: ${joinAck?.error || 'unknown'}`);

    const received = new Promise((resolve, reject) => {
      socket.once(`smoke:vercel-event:${MARKER}`, resolve);
      setTimeout(() => reject(new Error('cross-process event timeout')), 7000);
    });

    const childCode = [
      `require('dotenv').config({ path: ${JSON.stringify(path.join(__dirname, '..', '.env'))} });`,
      `const realtime = require(${JSON.stringify(path.join(__dirname, '..', 'dist', 'shared', 'services', 'realtime', 'index.js'))});`,
      `realtime.emitToUser(${JSON.stringify(USER_ID)}, ${JSON.stringify(`smoke:vercel-event:${MARKER}`)}, { marker: ${JSON.stringify(MARKER)} });`,
      'setTimeout(() => process.exit(0), 300);',
    ].join(' ');

    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['-e', childCode], { cwd: path.join(__dirname, '..'), stdio: 'ignore' });
      child.once('error', reject);
      child.once('exit', (code) => code === 0 ? resolve() : reject(new Error(`emitter exit ${code}`)));
    });

    const payload = await received;
    if (payload?.marker !== MARKER) throw new Error('cross-process marker mismatch');

    console.log(JSON.stringify({
      ok: true,
      checks: {
        websocketTransport: true,
        jwtHandshake: true,
        boardroomRoomJoin: true,
        crossProcessRedisFanout: true,
      },
      user: USER_ID,
      session: SESSION_ID,
    }, null, 2));
  } finally {
    socket.close();
    closeRealtime();
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((err) => {
  fail(err instanceof Error ? err.message : String(err));
});
