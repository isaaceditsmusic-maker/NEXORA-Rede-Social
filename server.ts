import express from 'express';
import http from 'http';
import path from 'path';
import dotenv from 'dotenv';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createServer as createViteServer } from 'vite';
import { requireAuth, listUserSessions, revokeUserSession, AuthenticatedRequest } from './src/server/auth.ts';
import { aiRouter } from './src/server/ai.ts';
import { uploadsRouter, serveSafeUpload } from './src/server/uploads.ts';
import { paymentsRouter } from './src/server/payments.ts';
import { attachRealtimeServer } from './src/server/realtime.ts';

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    })
  );

  app.use(express.json({ limit: '2mb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please wait a moment.' },
  });
  app.use('/api', apiLimiter);

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'nexora-platform',
      aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
      paymentsConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
    });
  });

  // Session management endpoints
  app.get('/api/sessions', requireAuth, (req: AuthenticatedRequest, res) => {
    const sessions = listUserSessions(req.user!.uid);
    res.json({ sessions, currentSessionId: req.sessionId });
  });

  app.delete('/api/sessions/:sessionId', requireAuth, (req: AuthenticatedRequest, res) => {
    const ok = revokeUserSession(req.user!.uid, String(req.params.sessionId));
    if (!ok) {
      return res.status(404).json({ error: 'Session not found.' });
    }
    res.json({ revoked: true });
  });

  // Protected modular API routers
  app.use('/api/ai', aiRouter);
  app.use('/api/uploads', uploadsRouter);
  app.use('/api/payments', paymentsRouter);

  // Safe uploaded media serving
  app.get('/uploads/:filename', (req, res) => {
    const safePath = serveSafeUpload(String(req.params.filename));
    if (!safePath) {
      return res.status(404).json({ error: 'File not found.' });
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(safePath);
  });

  const server = http.createServer(app);
  attachRealtimeServer(server);

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`NEXORA Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NEXORA server:', err);
  process.exit(1);
});
