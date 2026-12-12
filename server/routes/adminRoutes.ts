import { Router } from 'express';
import { AdminController } from '../controllers/AdminController.ts';
import { PaymentController } from '../controllers/PaymentController.ts';
import { requireAdmin, requireAuth } from '../middlewares/authMiddleware.ts';

export const adminRoutes = Router();
adminRoutes.use(requireAuth, requireAdmin);

adminRoutes.get('/overview', AdminController.getOverview);
adminRoutes.get('/users', AdminController.listUsers);
adminRoutes.patch('/users/:id', AdminController.updateUser);
adminRoutes.delete('/users/:id', AdminController.deleteUser);
adminRoutes.get('/payments', PaymentController.listAdminPayments);
adminRoutes.patch('/payments/:id/review', PaymentController.reviewAdminPayment);
adminRoutes.get('/academics', AdminController.getAcademics);
adminRoutes.get('/storage', AdminController.getStorage);
adminRoutes.patch('/storage/documents/:id/flag', AdminController.flagDocument);
adminRoutes.get('/settings', AdminController.getSettings);
adminRoutes.patch('/settings', AdminController.updateSettings);
adminRoutes.post('/broadcast', AdminController.broadcast);
adminRoutes.get('/logs', AdminController.listLogs);
