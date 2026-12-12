import { Router } from 'express';
import { ResourceController, uploadMiddleware } from '../controllers/ResourceController.ts';
import { requireAuth, requirePaidAccess } from '../middlewares/authMiddleware.ts';

export const resourceRoutes = Router();
resourceRoutes.use(requireAuth, requirePaidAccess);

// Notes
resourceRoutes.get('/subjects/:subjectId/notes', ResourceController.listNotes);
resourceRoutes.post('/subjects/:subjectId/notes', ResourceController.createNote);
resourceRoutes.patch('/notes/:id', ResourceController.updateNote);
resourceRoutes.delete('/notes/:id', ResourceController.deleteNote);

// Folders & Documents
resourceRoutes.get('/subjects/:subjectId/documents', ResourceController.listDocuments);
resourceRoutes.post('/subjects/:subjectId/folders', ResourceController.createFolder);
resourceRoutes.delete('/folders/:id', ResourceController.deleteFolder);
resourceRoutes.post('/subjects/:subjectId/documents', uploadMiddleware.single('file'), ResourceController.uploadDocument);
resourceRoutes.patch('/documents/:id', ResourceController.updateDocument);
resourceRoutes.get('/documents/:id/download', ResourceController.downloadDocument);
resourceRoutes.delete('/documents/:id', ResourceController.deleteDocument);

// Videos
resourceRoutes.get('/subjects/:subjectId/videos', ResourceController.listVideos);
resourceRoutes.post('/subjects/:subjectId/videos', uploadMiddleware.single('file'), ResourceController.createVideo);
resourceRoutes.get('/videos/:id/stream', ResourceController.streamVideo);
resourceRoutes.delete('/videos/:id', ResourceController.deleteVideo);

// Saved Links
resourceRoutes.get('/subjects/:subjectId/links', ResourceController.listLinks);
resourceRoutes.post('/subjects/:subjectId/links', ResourceController.createLink);
resourceRoutes.patch('/links/:id', ResourceController.updateLink);
resourceRoutes.delete('/links/:id', ResourceController.deleteLink);

// Favorites, Global Search & Notifications
resourceRoutes.get('/favorites', ResourceController.getFavorites);
resourceRoutes.get('/search', ResourceController.search);
resourceRoutes.get('/notifications', ResourceController.listNotifications);
resourceRoutes.patch('/notifications/:id/read', ResourceController.markNotificationRead);
resourceRoutes.post('/notifications/read-all', ResourceController.markAllNotificationsRead);
resourceRoutes.post('/notifications/push-subscription', ResourceController.savePushSubscription);
