import { Router } from 'express';
import { AuthController } from '../controllers/AuthController.ts';
import { rateLimit, requireAuth, requirePaidAccess } from '../middlewares/authMiddleware.ts';

export const authRoutes = Router();

authRoutes.get('/public/config', AuthController.getPublicConfig);
authRoutes.post('/auth/register', rateLimit(20, 10 * 60 * 1000), AuthController.register);
authRoutes.post('/auth/setup-space', requireAuth, requirePaidAccess, AuthController.setupSpace);
authRoutes.post('/auth/login', rateLimit(25, 10 * 60 * 1000), AuthController.login);
authRoutes.post('/auth/logout', requireAuth, AuthController.logout);
authRoutes.get('/auth/me', requireAuth, AuthController.me);
authRoutes.post('/auth/verify-email', requireAuth, AuthController.verifyEmail);
authRoutes.post('/auth/forgot-password', rateLimit(10, 10 * 60 * 1000), AuthController.forgotPassword);
authRoutes.post('/auth/reset-password', rateLimit(10, 10 * 60 * 1000), AuthController.resetPassword);
authRoutes.patch('/auth/profile', requireAuth, AuthController.updateProfile);
authRoutes.delete('/auth/sessions/:id', requireAuth, AuthController.revokeSession);
