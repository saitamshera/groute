import 'dotenv/config';
import http from 'http';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import express from 'express';
import cors from 'cors';
import { Server as SocketIOServer } from 'socket.io';
import { initDb, flushLocalDb } from './models/db.js';
import { initRedis } from './services/redisStore.js';
import { setupSockets } from './sockets/socketHandler.js';
import apiRoutes from './routes/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);

const PORT = process.env.PORT || 5000;
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

// CORS configuration (supports comma-separated URLs or wildcard)
const configuredOrigins = process.env.CLIENT_URL ? process.env.CLIENT_URL.split(',').map(u => u.trim()) : [];
const defaultOrigins = [
  'http://localhost:5173', 
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174'
];
const allowedOrigins = [...new Set([...configuredOrigins, ...defaultOrigins])];

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (allowedOrigins.includes('*') || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    if (process.env.NODE_ENV !== 'production') {
      const isLocalOrLan = /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/i.test(origin);
      if (isLocalOrLan) return callback(null, true);
    }
    return callback(new Error('Not allowed by CORS'));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
};

function hasUnsafeKeys(obj) {
  if (!obj || typeof obj !== 'object') return false;
  if (Array.isArray(obj)) {
    return obj.some(item => hasUnsafeKeys(item));
  }
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return true;
    }
    if (hasUnsafeKeys(obj[key])) return true;
  }
  return false;
}

app.set('trust proxy', Number(process.env.TRUST_PROXY || 1));
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  next();
});

app.use(cors(corsOptions));

// Lightweight built-in async gzip compression for API & static JSON responses >= 1KB
app.use((req, res, next) => {
  const acceptEncoding = req.headers['accept-encoding'] || '';
  if (!acceptEncoding.includes('gzip')) return next();

  const origJson = res.json.bind(res);
  res.json = (body) => {
    if (res.headersSent) return res;
    const jsonStr = JSON.stringify(body);
    if (jsonStr.length < 1024) {
      return origJson(body);
    }
    const buf = Buffer.from(jsonStr, 'utf8');
    zlib.gzip(buf, (err, compressed) => {
      if (res.headersSent) return;
      if (err) {
        return origJson(body);
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Vary', 'Accept-Encoding');
      res.send(compressed);
    });
    return res;
  };
  next();
});

app.use(express.json({ limit: '512kb' }));
app.use(express.urlencoded({ extended: true, limit: '512kb' }));

// Reject NoSQL operator keys ($) and dot-notation keys in request payloads/queries
app.use((req, res, next) => {
  if (hasUnsafeKeys(req.body) || hasUnsafeKeys(req.query)) {
    return res.status(400).json({ error: 'Invalid characters in request payload.' });
  }
  next();
});

// Request logging middleware
app.use((req, res, next) => {
  if (process.env.NODE_ENV !== 'test') {
    console.log(`[HTTP] ${req.method} ${req.originalUrl}`);
  }
  next();
});

// Setup Socket.IO with shared CORS options (supports LAN phones in dev)
const io = new SocketIOServer(server, {
  cors: corsOptions
});

// Attach socket IO handlers
setupSockets(io);
app.set('io', io);

// Healthcheck endpoint
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'GroupRoute Location Intelligence Platform',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// Register API Routes
app.use('/api', apiRoutes);

// Serve frontend static assets if dist exists (e.g. single-service deployment)
const frontendDist = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      return next();
    }
    res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('[Server Error]', err);
  res.status(err.status || 500).json({
    error: err.message || 'Internal server error occurred.'
  });
});

// Start Server
async function startServer() {
  try {
    await initDb();
    await initRedis();

    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.error(`[Server Error] Port ${PORT} is already in use.`);
        console.error(`Free the port on Windows (PowerShell/CMD): netstat -ano | findstr :${PORT}  ->  taskkill /F /PID <PID>`);
        console.error(`Free the port on macOS/Linux: lsof -ti :${PORT} | xargs kill -9`);
        process.exit(1);
      } else {
        console.error('[Server Error] Unhandled server error:', err);
      }
    });

    server.listen(PORT, () => {
      console.log(`
╔═══════════════════════════════════════════════════════════════╗
║                                                               ║
║   🚀 GroupRoute Real-Time Location Platform Server            ║
║                                                               ║
║   • REST API:     http://localhost:${PORT}/api                   ║
║   • Health Check: http://localhost:${PORT}/api/health            ║
║   • Socket.IO:    ws://localhost:${PORT}                        ║
║   • Frontend:     ${CLIENT_URL}                       ║
║                                                               ║
╚═══════════════════════════════════════════════════════════════╝
      `);
    });
  } catch (err) {
    console.error('Fatal error starting GroupRoute server:', err);
    process.exit(1);
  }
}

// Graceful Shutdown Handlers
let isShuttingDown = false;
const shutdown = async () => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log('[Server] Gracefully shutting down...');

  const forceTimer = setTimeout(() => {
    console.error('[Server] Could not close connections in time, forcefully shutting down');
    process.exit(1);
  }, 1500);
  if (typeof forceTimer.unref === 'function') {
    forceTimer.unref();
  }

  try {
    await flushLocalDb();
  } catch (err) {
    console.error('[Server] Failed to flush local DB on shutdown:', err.message);
  }

  try {
    io.close();
  } catch {}
  if (typeof server.closeIdleConnections === 'function') {
    server.closeIdleConnections();
  }
  if (typeof server.closeAllConnections === 'function') {
    server.closeAllConnections();
  }

  server.close(() => {
    clearTimeout(forceTimer);
    console.log('[Server] HTTP/Socket.IO server closed.');
    process.exit(0);
  });
};

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
process.once('SIGUSR2', shutdown); // nodemon restart signal

startServer();

export { app, server, io };
