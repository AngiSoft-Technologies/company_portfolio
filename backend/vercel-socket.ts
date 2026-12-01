// Vercel Socket.IO WebSocket Function.
//
// Vercel Functions support WebSocket upgrades when the default export is a
// Node.js HTTP server. The Socket.IO protocol is kept, but the client must use
// the WebSocket transport directly (no HTTP long-polling) and point at
// /api/socket-io/socket.io.
//
// Events emitted by API Functions arrive over the Redis event bus because API
// and Socket.IO functions are different processes. initRealtime() subscribes
// to that bus on boot.

import { createServer } from 'node:http';
import { getAllowedOrigins } from './src/shared/config/origins';
import { initRealtime } from './src/shared/services/realtime';

const server = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, service: 'realtime' }));
    return;
  }
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: false, error: 'not_found' }));
});

initRealtime(server, getAllowedOrigins());

export default server;
