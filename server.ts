import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { rateLimit } from './server/middlewares/authMiddleware.ts';
import { authRoutes } from './server/routes/authRoutes.ts';
import { paymentRoutes } from './server/routes/paymentRoutes.ts';
import { academicRoutes } from './server/routes/academicRoutes.ts';
import { resourceRoutes } from './server/routes/resourceRoutes.ts';
import { adminRoutes } from './server/routes/adminRoutes.ts';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

// Defense-in-depth HTTP security headers (iframe-compatible for preview environments)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

// Strict same-origin enforcement & no-store caching on all API endpoints
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');

  const origin = req.headers.origin;
  const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (fetchSite === 'cross-site') {
    return res.status(403).json({ error: 'Origine de requête non autorisée.' });
  }
  if (origin && fetchSite !== 'same-origin') {
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    const expectedHostname = rawHost.replace(/:\d+$/, '').toLowerCase();
    const isLocalProxyHost = expectedHostname === 'localhost' || expectedHostname === '127.0.0.1' || expectedHostname === '0.0.0.0';
    let appUrlHostname = '';
    try {
      if (process.env.APP_URL) appUrlHostname = new URL(process.env.APP_URL).hostname.toLowerCase();
    } catch {
      // ignore invalid APP_URL
    }
    try {
      const originHostname = new URL(origin).hostname.toLowerCase();
      const allowedHostnames = new Set([expectedHostname, appUrlHostname].filter(Boolean));
      const matchesAllowed = allowedHostnames.has(originHostname);
      const isTrustedLocalProxyForward = isLocalProxyHost && originHostname.endsWith('.run.app');
      if (allowedHostnames.size > 0 && !matchesAllowed && !isTrustedLocalProxyForward) {
        return res.status(403).json({ error: 'Origine de requête non autorisée.' });
      }
    } catch {
      return res.status(403).json({ error: 'Origine de requête invalide.' });
    }
  }
  next();
});

// Global API rate-limit ceiling per client IP
app.use('/api', rateLimit(300, 5 * 60 * 1000, () => 'global-api'));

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

// Global error handler (sanitized messages, explicit handling of malformed JSON & upload limits)
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'Le fichier dépasse la taille maximale autorisée par le serveur.' });
      return;
    }
    res.status(400).json({ error: 'Erreur lors du téléversement du fichier.' });
    return;
  }

  if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
    res.status(400).json({ error: 'Corps de requête JSON invalide.' });
    return;
  }

  const msg = err instanceof Error ? err.message : 'Unknown error';
  console.error('[SORA API Error]', msg);
  res.status(500).json({ error: 'Une erreur serveur est survenue.' });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (isProd && fs.existsSync(distDir)) {
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html') || filePath.endsWith('sw.js') || filePath.endsWith('registerSW.js')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SORA MVC server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
