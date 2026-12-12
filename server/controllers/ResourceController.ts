import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { ResourceModel } from '../models/ResourceModel.ts';
import { createNotification, logActivity, UPLOADS_DIR } from '../models/database.ts';
import { isSafeHttpUrl, type AuthedRequest } from '../middlewares/authMiddleware.ts';

export const uploadMiddleware = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '');
      cb(null, `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 100 * 1024 * 1024 },
});

const noteBlockSchema = z.object({
  id: z.string().min(1).max(64),
  type: z.enum(['h1', 'h2', 'h3', 'paragraph', 'bullet', 'numbered', 'todo', 'quote', 'code', 'table', 'image', 'link']),
  content: z.string().max(10000).optional().default(''),
  checked: z.boolean().optional(),
  language: z.string().max(32).optional(),
  rows: z.array(z.array(z.string().max(500))).max(30).optional(),
  url: z.string().max(2000).optional(),
  caption: z.string().max(300).optional(),
});

const noteSchema = z.object({
  title: z.string().trim().min(1).max(200),
  blocks: z.array(noteBlockSchema).max(300).default([]),
  category: z.string().trim().min(1).max(60).optional().default('Cours'),
  is_pinned: z.boolean().optional(),
  is_archived: z.boolean().optional(),
  expected_version: z.number().int().optional(),
});

const linkSchema = z.object({
  title: z.string().trim().min(1).max(160),
  url: z.string().trim().min(4).max(2000),
  description: z.string().max(500).optional().default(''),
  category: z.string().trim().min(1).max(60).optional().default('Référence'),
});

function extractPlainText(blocks: Array<z.infer<typeof noteBlockSchema>>): string {
  return blocks
    .map((b) => {
      if (b.type === 'table' && b.rows) {
        return b.rows.map((r) => r.join(' ')).join(' ');
      }
      return `${b.content || ''} ${b.caption || ''}`.trim();
    })
    .filter(Boolean)
    .join('\n')
    .slice(0, 12000);
}

function detectVideoPlatform(url: string): { platform: string; thumbnail: string } {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if (host.includes('youtube.com') || host.includes('youtu.be')) {
      const videoId = host.includes('youtu.be')
        ? u.pathname.slice(1).split('/')[0]
        : u.searchParams.get('v') || u.pathname.split('/').pop() || '';
      const cleanId = videoId.replace(/[^a-zA-Z0-9_-]/g, '');
      return {
        platform: 'youtube',
        thumbnail: cleanId ? `https://i.ytimg.com/vi/${cleanId}/hqdefault.jpg` : '',
      };
    }
    if (host.includes('vimeo.com')) return { platform: 'vimeo', thumbnail: '' };
  } catch {
    // ignore
  }
  return { platform: 'other', thumbnail: '' };
}

function removeFileSafely(filenameOrPath: string, isFullPath = false): void {
  const target = isFullPath ? filenameOrPath : path.resolve(UPLOADS_DIR, path.basename(filenameOrPath));
  if ((isFullPath || target.startsWith(UPLOADS_DIR + path.sep)) && fs.existsSync(target)) {
    try {
      fs.unlinkSync(target);
    } catch {
      // ignore
    }
  }
}

export const ResourceController = {
  // NOTES
  listNotes(req: AuthedRequest, res: Response) {
    const subjectId = Number(req.params.subjectId);
    const userId = req.user!.id;
    if (!ResourceModel.verifySubjectOwner(subjectId, userId)) {
      return res.status(404).json({ error: 'Matière introuvable.' });
    }
    res.json(ResourceModel.listNotes(subjectId, userId, req.query.archived === 'true'));
  },

  createNote(req: AuthedRequest, res: Response) {
    const subjectId = Number(req.params.subjectId);
    const userId = req.user!.id;
    const subject = ResourceModel.verifySubjectOwner(subjectId, userId);
    if (!subject) return res.status(404).json({ error: 'Matière introuvable.' });

    const parsed = noteSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Contenu de note invalide.' });

    const safeBlocks = parsed.data.blocks.map((b) => ({
      ...b,
      url: b.url && (isSafeHttpUrl(b.url) || b.url.startsWith('/api/documents/')) ? b.url : '',
    }));

    const { id, record } = ResourceModel.createNote({
      userId,
      subjectId,
      title: parsed.data.title,
      contentJson: JSON.stringify(safeBlocks),
      plainText: extractPlainText(safeBlocks),
      category: parsed.data.category,
      isPinned: Boolean(parsed.data.is_pinned),
    });

    logActivity({
      userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'create',
      entityType: 'note',
      entityId: id,
      details: `Note « ${parsed.data.title} » ajoutée dans ${subject.name}`,
    });
    createNotification({
      userId,
      type: 'note',
      title: 'Note enregistrée',
      message: `Votre note « ${parsed.data.title} » dans ${subject.name} a été créée.`,
      linkUrl: `/app/subjects/${subjectId}?tab=notes`,
    });
    res.status(201).json(record);
  },

  updateNote(req: AuthedRequest, res: Response) {
    const id = Number(req.params.id);
    const userId = req.user!.id;
    const existing = ResourceModel.findNote(id, userId);
    if (!existing) return res.status(404).json({ error: 'Note introuvable.' });

    const parsed = noteSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });

    if (parsed.data.expected_version !== undefined && Number(existing.version) !== parsed.data.expected_version) {
      return res.status(409).json({
        error: 'Conflit de synchronisation détecté : une version plus récente existe sur le serveur.',
        serverNote: existing,
      });
    }

    let contentJson = String(existing.content_json);
    let plainText = String(existing.plain_text);
    if (parsed.data.blocks) {
      const safeBlocks = parsed.data.blocks.map((b) => ({
        ...b,
        url: b.url && (isSafeHttpUrl(b.url) || b.url.startsWith('/api/documents/')) ? b.url : '',
      }));
      contentJson = JSON.stringify(safeBlocks);
      plainText = extractPlainText(safeBlocks);
    }

    const updated = ResourceModel.updateNote(id, userId, existing, {
      title: parsed.data.title,
      contentJson,
      plainText,
      category: parsed.data.category,
      is_pinned: parsed.data.is_pinned,
      is_archived: parsed.data.is_archived,
    });
    res.json(updated);
  },

  deleteNote(req: AuthedRequest, res: Response) {
    if (!ResourceModel.deleteNote(Number(req.params.id), req.user!.id)) {
      return res.status(404).json({ error: 'Note introuvable.' });
    }
    res.json({ deleted: true });
  },

  // FOLDERS & DOCUMENTS
  listDocuments(req: AuthedRequest, res: Response) {
    const subjectId = Number(req.params.subjectId);
    const userId = req.user!.id;
    if (!ResourceModel.verifySubjectOwner(subjectId, userId)) {
      return res.status(404).json({ error: 'Matière introuvable.' });
    }
    res.json(ResourceModel.listFoldersAndDocuments(subjectId, userId));
  },

  createFolder(req: AuthedRequest, res: Response) {
    const subjectId = Number(req.params.subjectId);
    const userId = req.user!.id;
    if (!ResourceModel.verifySubjectOwner(subjectId, userId)) {
      return res.status(404).json({ error: 'Matière introuvable.' });
    }
    const parsed = z.object({ name: z.string().trim().min(1).max(100) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Nom de dossier invalide.' });
    res.status(201).json(ResourceModel.createFolder(userId, subjectId, parsed.data.name));
  },

  deleteFolder(req: AuthedRequest, res: Response) {
    if (!ResourceModel.deleteFolder(Number(req.params.id), req.user!.id)) {
      return res.status(404).json({ error: 'Dossier introuvable.' });
    }
    res.json({ deleted: true });
  },

  uploadDocument(req: AuthedRequest, res: Response) {
    const subjectId = Number(req.params.subjectId);
    const userId = req.user!.id;
    const file = req.file;
    if (!file) return res.status(400).json({ error: 'Aucun fichier fourni.' });

    const subject = ResourceModel.verifySubjectOwner(subjectId, userId);
    if (!subject) {
      removeFileSafely(file.path, true);
      return res.status(404).json({ error: 'Matière introuvable.' });
    }

    const { maxBytes, allowedExts } = ResourceModel.getUploadPolicy();
    const ext = path.extname(file.originalname).replace('.', '').toLowerCase();
    if (!ext || !allowedExts.has(ext)) {
      removeFileSafely(file.path, true);
      return res.status(400).json({ error: `Format de fichier « .${ext || '?'} » non autorisé.` });
    }
    if (file.size > maxBytes) {
      removeFileSafely(file.path, true);
      return res.status(400).json({ error: `Le fichier dépasse la taille maximale autorisée (${Math.round(maxBytes / 1048576)} Mo).` });
    }

    const quota = ResourceModel.getUserQuota(userId);
    if (quota && quota.used_bytes + file.size > quota.quota_bytes) {
      removeFileSafely(file.path, true);
      return res.status(400).json({ error: 'Quota de stockage dépassé. Libérez de l’espace ou contactez un administrateur.' });
    }

    const displayName = String(req.body.display_name || file.originalname).trim().slice(0, 180) || file.originalname;
    const description = String(req.body.description || '').trim().slice(0, 500);
    const folderId = req.body.folder_id ? Number(req.body.folder_id) : null;
    if (folderId && !ResourceModel.folderExistsInSubject(folderId, subjectId, userId)) {
      removeFileSafely(file.path, true);
      return res.status(400).json({ error: 'Dossier invalide.' });
    }

    const { id, record } = ResourceModel.createDocument({
      userId,
      subjectId,
      folderId,
      originalName: file.originalname.slice(0, 240),
      displayName,
      mimeType: file.mimetype || 'application/octet-stream',
      extension: ext,
      sizeBytes: file.size,
      storageFilename: file.filename,
      description,
    });

    logActivity({
      userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'upload',
      entityType: 'document',
      entityId: id,
      details: `Document « ${displayName} » ajouté dans ${subject.name}`,
    });
    createNotification({
      userId,
      type: 'document',
      title: 'Document ajouté',
      message: `« ${displayName} » a été enregistré dans ${subject.name}.`,
      linkUrl: `/app/subjects/${subjectId}?tab=documents`,
    });
    res.status(201).json(record);
  },

  updateDocument(req: AuthedRequest, res: Response) {
    const id = Number(req.params.id);
    const userId = req.user!.id;
    const existing = ResourceModel.findDocument(id, userId);
    if (!existing) return res.status(404).json({ error: 'Document introuvable.' });

    const parsed = z
      .object({
        display_name: z.string().trim().min(1).max(180).optional(),
        description: z.string().max(500).optional(),
        folder_id: z.union([z.number().int().positive(), z.null()]).optional(),
        is_important: z.boolean().optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });

    res.json(ResourceModel.updateDocument(id, userId, existing, parsed.data));
  },

  downloadDocument(req: AuthedRequest, res: Response) {
    const doc = ResourceModel.findDocument(Number(req.params.id), req.user!.id);
    if (!doc) return res.status(404).json({ error: 'Document introuvable.' });

    const resolvedPath = path.resolve(UPLOADS_DIR, path.basename(String(doc.storage_filename)));
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: 'Fichier introuvable sur le serveur.' });
    }

    const inline = req.query.inline === 'true';
    const safeName = String(doc.display_name).replace(/["\r\n]/g, '');
    res.setHeader('Content-Type', String(doc.mime_type || 'application/octet-stream'));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`);
    fs.createReadStream(resolvedPath).pipe(res);
  },

  deleteDocument(req: AuthedRequest, res: Response) {
    const storageFilename = ResourceModel.deleteDocument(Number(req.params.id), req.user!.id);
    if (!storageFilename) return res.status(404).json({ error: 'Document introuvable.' });
    removeFileSafely(storageFilename);
    res.json({ deleted: true });
  },

  // VIDEOS
  listVideos(req: AuthedRequest, res: Response) {
    const subjectId = Number(req.params.subjectId);
    const userId = req.user!.id;
    if (!ResourceModel.verifySubjectOwner(subjectId, userId)) {
      return res.status(404).json({ error: 'Matière introuvable.' });
    }
    res.json(ResourceModel.listVideos(subjectId, userId));
  },

  createVideo(req: AuthedRequest, res: Response) {
    const subjectId = Number(req.params.subjectId);
    const userId = req.user!.id;
    const file = req.file;
    const subject = ResourceModel.verifySubjectOwner(subjectId, userId);
    if (!subject) {
      if (file) removeFileSafely(file.path, true);
      return res.status(404).json({ error: 'Matière introuvable.' });
    }

    const title = String(req.body.title || '').trim();
    const description = String(req.body.description || '').trim().slice(0, 600);
    const category = String(req.body.category || 'Cours magistral').trim().slice(0, 60);
    if (title.length < 2) {
      if (file) removeFileSafely(file.path, true);
      return res.status(400).json({ error: 'Veuillez indiquer un titre de vidéo.' });
    }

    if (file) {
      const { maxBytes } = ResourceModel.getUploadPolicy();
      const ext = path.extname(file.originalname).replace('.', '').toLowerCase();
      if (!['mp4', 'webm', 'ogg', 'mov'].includes(ext)) {
        removeFileSafely(file.path, true);
        return res.status(400).json({ error: 'Format vidéo non pris en charge (mp4, webm, ogg, mov).' });
      }
      if (file.size > maxBytes) {
        removeFileSafely(file.path, true);
        return res.status(400).json({ error: 'La vidéo dépasse la taille maximale autorisée.' });
      }
      const { id, record } = ResourceModel.createUploadedVideo({
        userId,
        subjectId,
        title,
        description,
        storageFilename: file.filename,
        category,
        sizeBytes: file.size,
      });
      logActivity({
        userId,
        actorEmail: req.user!.email,
        actorRole: req.user!.roleSlug,
        action: 'create',
        entityType: 'video',
        entityId: id,
        details: `Vidéo personnelle « ${title} » ajoutée dans ${subject.name}`,
      });
      return res.status(201).json(record);
    }

    const rawUrl = String(req.body.url || '').trim();
    if (!isSafeHttpUrl(rawUrl)) {
      return res.status(400).json({ error: 'URL de vidéo invalide (http:// ou https:// requis).' });
    }
    const { platform, thumbnail } = detectVideoPlatform(rawUrl);
    const { id, record } = ResourceModel.createUrlVideo({
      userId,
      subjectId,
      title,
      description,
      url: rawUrl,
      platform,
      thumbnailUrl: thumbnail,
      category,
    });
    logActivity({
      userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'create',
      entityType: 'video',
      entityId: id,
      details: `Vidéo « ${title} » ajoutée dans ${subject.name}`,
    });
    res.status(201).json(record);
  },

  streamVideo(req: AuthedRequest, res: Response) {
    const video = ResourceModel.findUploadedVideo(Number(req.params.id), req.user!.id);
    if (!video || !video.storage_filename) return res.status(404).json({ error: 'Vidéo introuvable.' });

    const resolvedPath = path.resolve(UPLOADS_DIR, path.basename(video.storage_filename));
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: 'Fichier vidéo introuvable.' });
    }
    res.sendFile(resolvedPath);
  },

  deleteVideo(req: AuthedRequest, res: Response) {
    const result = ResourceModel.deleteVideo(Number(req.params.id), req.user!.id);
    if (!result) return res.status(404).json({ error: 'Vidéo introuvable.' });
    if (result.isUpload && result.storageFilename) {
      removeFileSafely(result.storageFilename);
    }
    res.json({ deleted: true });
  },

  // SAVED LINKS
  listLinks(req: AuthedRequest, res: Response) {
    const subjectId = Number(req.params.subjectId);
    const userId = req.user!.id;
    if (!ResourceModel.verifySubjectOwner(subjectId, userId)) {
      return res.status(404).json({ error: 'Matière introuvable.' });
    }
    res.json(ResourceModel.listLinks(subjectId, userId));
  },

  createLink(req: AuthedRequest, res: Response) {
    const subjectId = Number(req.params.subjectId);
    const userId = req.user!.id;
    const subject = ResourceModel.verifySubjectOwner(subjectId, userId);
    if (!subject) return res.status(404).json({ error: 'Matière introuvable.' });

    const parsed = linkSchema.safeParse(req.body);
    if (!parsed.success || !isSafeHttpUrl(parsed.data.url)) {
      return res.status(400).json({ error: 'Lien invalide (URL http:// ou https:// requise).' });
    }

    const domain = new URL(parsed.data.url).hostname.replace(/^www\./, '');
    const { id, record } = ResourceModel.createLink({
      userId,
      subjectId,
      title: parsed.data.title,
      url: parsed.data.url,
      description: parsed.data.description,
      category: parsed.data.category,
      domain,
    });
    logActivity({
      userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'create',
      entityType: 'saved_link',
      entityId: id,
      details: `Lien « ${parsed.data.title} » ajouté dans ${subject.name}`,
    });
    res.status(201).json(record);
  },

  updateLink(req: AuthedRequest, res: Response) {
    const id = Number(req.params.id);
    const userId = req.user!.id;
    const existing = ResourceModel.findLink(id, userId);
    if (!existing) return res.status(404).json({ error: 'Lien introuvable.' });

    const parsed = linkSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });
    if (parsed.data.url && !isSafeHttpUrl(parsed.data.url)) {
      return res.status(400).json({ error: 'URL invalide.' });
    }

    const nextUrl = parsed.data.url ?? String(existing.url);
    const domain = new URL(nextUrl).hostname.replace(/^www\./, '');
    res.json(ResourceModel.updateLink(id, userId, existing, { ...parsed.data, url: nextUrl, domain }));
  },

  deleteLink(req: AuthedRequest, res: Response) {
    if (!ResourceModel.deleteLink(Number(req.params.id), req.user!.id)) {
      return res.status(404).json({ error: 'Lien introuvable.' });
    }
    res.json({ deleted: true });
  },

  // FAVORITES, SEARCH & NOTIFICATIONS
  getFavorites(req: AuthedRequest, res: Response) {
    res.json(ResourceModel.getFavorites(req.user!.id));
  },

  search(req: AuthedRequest, res: Response) {
    const q = String(req.query.q || '').trim();
    if (!q) {
      return res.json({ semesters: [], units: [], subjects: [], notes: [], documents: [], videos: [], links: [] });
    }
    res.json(ResourceModel.globalSearch(req.user!.id, q));
  },

  listNotifications(req: AuthedRequest, res: Response) {
    res.json(ResourceModel.listNotifications(req.user!.id));
  },

  markNotificationRead(req: AuthedRequest, res: Response) {
    ResourceModel.markNotificationRead(Number(req.params.id), req.user!.id);
    res.json({ ok: true });
  },

  markAllNotificationsRead(req: AuthedRequest, res: Response) {
    ResourceModel.markAllNotificationsRead(req.user!.id);
    res.json({ ok: true });
  },

  savePushSubscription(req: AuthedRequest, res: Response) {
    const parsed = z
      .object({
        endpoint: z.string().min(4).max(1000),
        keys: z.record(z.string(), z.string()).optional().default({}),
        enabled: z.boolean().optional().default(true),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Souscription invalide.' });

    ResourceModel.savePushSubscription(req.user!.id, parsed.data.endpoint, parsed.data.keys, parsed.data.enabled);
    res.json({ saved: true });
  },
};
