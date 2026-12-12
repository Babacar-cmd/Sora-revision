import { Router } from 'express';
import { PaymentController } from '../controllers/PaymentController.ts';
import { rateLimit, requireAuth } from '../middlewares/authMiddleware.ts';

export const paymentRoutes = Router();
paymentRoutes.use(requireAuth);

paymentRoutes.get('/payments/me', PaymentController.getMyPayments);
paymentRoutes.post('/payments/submit', rateLimit(15, 10 * 60 * 1000), PaymentController.submitPayment);
