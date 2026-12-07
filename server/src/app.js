import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import { Server as SocketIOServer } from 'socket.io';
import { createStore } from './db/index.js';
import { GameManager } from './engine/gameManager.js';
import { createApiRouter } from './routes/apiRoutes.js';
import { registerSocketHandlers } from './socket/registerSocketHandlers.js';
import { handleApiRequest } from '../../api/handler.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createMindArenaApp(options = {}) {
  const app = express();
  const server = http.createServer(app);

  const corsOrigin = options.corsOrigin || process.env.CORS_ORIGIN || '*';
  app.use(
    cors({
      origin: corsOrigin === '*' ? true : corsOrigin.split(','),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '1mb' }));

  const io = new SocketIOServer(server, {
    cors: {
      origin: corsOrigin === '*' ? true : corsOrigin.split(','),
      credentials: true,
    },
  });

  const useFirebaseApi = options.useFirebaseApi ?? Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT ||
    (process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY)
  );
  const store = options.store || createStore({
    dbPath: options.dbPath,
    forceSqlite: options.forceSqlite || useFirebaseApi,
  });
  const gameManager = new GameManager(store, io);

  if (useFirebaseApi) {
    app.use('/api', (req, res) => handleApiRequest(req, res));
  } else {
    app.use(
      '/api',
      createApiRouter({
        store,
        gameManager,
        enableRateLimit: options.enableRateLimit !== false,
      })
    );
  }

  registerSocketHandlers(io, store, gameManager);

  // Serve client production build if present
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  return { app, server, io, store, gameManager };
}
