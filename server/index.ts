import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import type { C2SMessage } from '../shared/protocol.js';
import { RoomManager } from './roomManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createAppServer() {
  const app = express();
  const roomManager = new RoomManager();

  app.set('trust proxy', true);

  app.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      rooms: roomManager.rooms.size,
      uptimeSec: Math.round(process.uptime()),
    });
  });

  // Serve built client assets when running from dist/server/index.js
  const clientDistDir = path.resolve(__dirname, '../client');
  app.use(express.static(clientDistDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as C2SMessage;
        if (!parsed || typeof parsed.type !== 'string') return;
        roomManager.handleMessage(ws, parsed);
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      roomManager.handleDisconnect(ws);
    });

    ws.on('error', () => {
      roomManager.handleDisconnect(ws);
    });
  });

  const closeAll = () =>
    new Promise<void>((resolve) => {
      roomManager.dispose();
      wss.close(() => {
        server.close(() => resolve());
      });
    });

  return { app, server, wss, roomManager, closeAll };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const port = Number(process.env.PORT || 3000);
  const { server, closeAll } = createAppServer();
  server.listen(port, '0.0.0.0', () => {
    console.log(`[熄灯 404] 服务端已启动: http://0.0.0.0:${port}`);
  });

  const shutdown = () => {
    closeAll().then(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
