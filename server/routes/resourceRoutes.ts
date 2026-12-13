import { Router } from 'express';
import { ResourceController, uploadMiddleware } from '../controllers/ResourceController.ts';
import { rateLimit, requireAuth, requireMediaAccess, requirePaidAccess } from '../middlewares/authMiddleware.ts';

export const resourceRoutes = Router();

// Media delivery routes accept either Authorization: Bearer OR a short-lived resource-scoped ?mt= token
resourceRoutes.get('/documents/:id/download', requireMediaAccess('document'), ResourceController.downloadDocument);
resourceRoutes.get('/videos/:id/stream', requireMediaAccess('video'), ResourceController.streamVideo);

resourceRoutes.use(requireAuth, requirePaidAccess);

// Short-lived scoped media token minter (5 min TTL, bound to a single owned resource)
resourceRoutes.post('/media-token', rateLimit(120, 5 * 60 * 1000), ResourceController.issueMediaToken);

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
resourceRoutes.delete('/documents/:id', ResourceController.deleteDocument);

// Videos
resourceRoutes.get('/subjects/:subjectId/videos', ResourceController.listVideos);
resourceRoutes.post('/subjects/:subjectId/videos', uploadMiddleware.single('file'), ResourceController.createVideo);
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
