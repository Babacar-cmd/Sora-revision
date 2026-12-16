import express from 'express';
import { authAndPaymentsRouter } from './routes/authAndPayments.ts';
import { studentAcademicsRouter } from './routes/studentAcademics.ts';
import { adminRouter } from './routes/adminRoutes.ts';

export function createApiApp(): express.Express {
  const app = express();

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Mount PostgreSQL-backed API routes
  app.use('/api', authAndPaymentsRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api', studentAcademicsRouter);

  // Unknown API endpoints return JSON 404 (never HTML fallback)
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Endpoint API introuvable.' });
  });

  return app;
}
