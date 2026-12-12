import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { authRoutes } from './server/routes/authRoutes.ts';
import { paymentRoutes } from './server/routes/paymentRoutes.ts';
import { academicRoutes } from './server/routes/academicRoutes.ts';
import { resourceRoutes } from './server/routes/resourceRoutes.ts';
import { adminRoutes } from './server/routes/adminRoutes.ts';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));

// Security headers (iframe-compatible)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Mount MVC API routers
app.use('/api', authRoutes);
app.use('/api', paymentRoutes);
app.use('/api', academicRoutes);
app.use('/api', resourceRoutes);
app.use('/api/admin', adminRoutes);

// API 404 fallback
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint introuvable.' });
});

// Global error handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[SORA API Error]', err.message);
  res.status(500).json({ error: 'Une erreur serveur est survenue.' });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (isProd && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SORA MVC server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
