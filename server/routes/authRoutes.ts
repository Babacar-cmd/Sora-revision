import { Router } from 'express';
import { AuthController } from '../controllers/AuthController.ts';
import { rateLimit, requireAuth, requirePaidAccess } from '../middlewares/authMiddleware.ts';

export const authRoutes = Router();

const emailKey = (req: { body?: Record<string, unknown> }) =>
  typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 160) : '';

authRoutes.get('/public/config', AuthController.getPublicConfig);
authRoutes.post('/auth/register', rateLimit(15, 10 * 60 * 1000), AuthController.register);
authRoutes.post('/auth/setup-space', requireAuth, requirePaidAccess, AuthController.setupSpace);
authRoutes.post('/auth/login', rateLimit(15, 10 * 60 * 1000, emailKey), AuthController.login);
authRoutes.post('/auth/logout', requireAuth, AuthController.logout);
authRoutes.get('/auth/me', requireAuth, AuthController.me);
authRoutes.post('/auth/verify-email', requireAuth, rateLimit(10, 10 * 60 * 1000), AuthController.verifyEmail);
authRoutes.post('/auth/change-password', requireAuth, rateLimit(10, 10 * 60 * 1000), AuthController.changePassword);
authRoutes.post('/auth/forgot-password', rateLimit(5, 15 * 60 * 1000, emailKey), AuthController.forgotPassword);
authRoutes.post('/auth/reset-password', rateLimit(8, 15 * 60 * 1000, emailKey), AuthController.resetPassword);
authRoutes.patch('/auth/profile', requireAuth, AuthController.updateProfile);
authRoutes.delete('/auth/sessions/:id', requireAuth, AuthController.revokeSession);
