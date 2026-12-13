import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { ResourceModel } from '../models/ResourceModel.ts';
import { createNotification, logActivity, UPLOADS_DIR } from '../models/database.ts';
import {
  createScopedMediaToken,
  isSafeHttpUrl,
  parsePositiveIntId,
  type AuthedRequest,
} from '../middlewares/authMiddleware.ts';

const FORBIDDEN_EXTENSIONS = new Set([
  'html',
  'htm',
  'xhtml',
  'svg',
  'svgz',
  'xml',
  'js',
  'mjs',
  'cjs',
  'jsx',
  'ts',
  'tsx',
  'php',
  'phtml',
  'asp',
  'aspx',
  'jsp',
  'exe',
  'dll',
  'bat',
  'cmd',
  'sh',
  'bash',
  'ps1',
  'msi',
  'jar',
  'vbs',
  'scr',
  'com',
]);

const SAFE_MIME_BY_EXT: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  mp4: 'video/mp4',
  webm: 'video/webm',
  ogg: 'video/ogg',
  mov: 'video/quicktime',
};

const INLINE_SAFE_EXTS = new Set(['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'txt']);

const VIDEO_MIME_BY_EXT: Record<string, string> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  ogg: 'video/ogg',
  mov: 'video/quicktime',
};

export const uploadMiddleware = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '').slice(0, 12);
      cb(null, `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 100 * 1024 * 1024, files: 1 },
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

const mediaTokenSchema = z.object({
  resource_type: z.enum(['document', 'video']),
  resource_id: z.coerce.number().int().positive(),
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
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') {
      const videoId = host === 'youtu.be'
        ? u.pathname.slice(1).split('/')[0]
        : u.searchParams.get('v') || u.pathname.split('/').pop() || '';
      const cleanId = videoId.replace(/[^a-zA-Z0-9_-]/g, '');
      return {
        platform: 'youtube',
        thumbnail: cleanId ? `https://i.ytimg.com/vi/${cleanId}/hqdefault.jpg` : '',
      };
    }
    if (host === 'vimeo.com' || host.endsWith('.vimeo.com')) return { platform: 'vimeo', thumbnail: '' };
  } catch {
    // ignore
  }
  return { platform: 'other', thumbnail: '' };
}

function removeFileSafely(filenameOrPath: string, isFullPath = false): void {
  const target = isFullPath ? path.resolve(filenameOrPath) : path.resolve(UPLOADS_DIR, path.basename(filenameOrPath));
  if (target.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(target)) {
    try {
      fs.unlinkSync(target);
    } catch {
      // ignore
    }
  }
}

function buildContentDisposition(disposition: 'inline' | 'attachment', filename: string): string {
  const asciiFallback = filename
    .replace(/[\r\n"\\]/g, '_')
    .replace(/[^\x20-\x7E]/g, '_')
    .trim() || 'document';
  const encoded = encodeURIComponent(filename.replace(/[\r\n]/g, '')).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `${disposition}; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

export const ResourceController = {
  // SCOPED MEDIA TOKEN
  issueMediaToken(req: AuthedRequest, res: Response) {
    const parsed = mediaTokenSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Paramètres de média invalides.' });
    }

    const userId = req.user!.id;
    const { resource_type, resource_id } = parsed.data;

    if (resource_type === 'document') {
      const doc = ResourceModel.findDocument(resource_id, userId);
      if (!doc) return res.status(404).json({ error: 'Document introuvable.' });
    } else {
      const video = ResourceModel.findUploadedVideo(resource_id, userId);
      if (!video) return res.status(404).json({ error: 'Vidéo introuvable.' });
    }

    const { token, expiresAt } = createScopedMediaToken({
      userId,
      resourceType: resource_type,
      resourceId: resource_id,
      ttlSeconds: 300,
    });
    res.json({ token, expiresAt });
  },

  // NOTES
  listNotes(req: AuthedRequest, res: Response) {
    const subjectId = parsePositiveIntId(req.params.subjectId);
    if (!subjectId) return res.status(400).json({ error: 'Identifiant de matière invalide.' });
    const userId = req.user!.id;
    if (!ResourceModel.verifySubjectOwner(subjectId, userId)) {
      return res.status(404).json({ error: 'Matière introuvable.' });
    }
    res.json(ResourceModel.listNotes(subjectId, userId, req.query.archived === 'true'));
  },

  createNote(req: AuthedRequest, res: Response) {
    const subjectId = parsePositiveIntId(req.params.subjectId);
    if (!subjectId) return res.status(400).json({ error: 'Identifiant de matière invalide.' });
    const userId = req.user!.id;
    const subject = ResourceModel.verifySubjectOwner(subjectId, userId);
    if (!subject) return res.status(404).json({ error: 'Matière introuvable.' });

    const parsed = noteSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Contenu de note invalide.' });

    const safeBlocks = parsed.data.blocks.map((b) => ({
      ...b,
      url: b.url && isSafeHttpUrl(b.url) ? b.url : '',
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
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant de note invalide.' });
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
        url: b.url && isSafeHttpUrl(b.url) ? b.url : '',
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
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant de note invalide.' });
    if (!ResourceModel.deleteNote(id, req.user!.id)) {
      return res.status(404).json({ error: 'Note introuvable.' });
    }
    res.json({ deleted: true });
  },

  // FOLDERS & DOCUMENTS
  listDocuments(req: AuthedRequest, res: Response) {
    const subjectId = parsePositiveIntId(req.params.subjectId);
    if (!subjectId) return res.status(400).json({ error: 'Identifiant de matière invalide.' });
    const userId = req.user!.id;
    if (!ResourceModel.verifySubjectOwner(subjectId, userId)) {
      return res.status(404).json({ error: 'Matière introuvable.' });
    }
    res.json(ResourceModel.listFoldersAndDocuments(subjectId, userId));
  },

  createFolder(req: AuthedRequest, res: Response) {
    const subjectId = parsePositiveIntId(req.params.subjectId);
    if (!subjectId) return res.status(400).json({ error: 'Identifiant de matière invalide.' });
    const userId = req.user!.id;
    if (!ResourceModel.verifySubjectOwner(subjectId, userId)) {
      return res.status(404).json({ error: 'Matière introuvable.' });
    }
    const parsed = z.object({ name: z.string().trim().min(1).max(100) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Nom de dossier invalide.' });
    res.status(201).json(ResourceModel.createFolder(userId, subjectId, parsed.data.name));
  },

  deleteFolder(req: AuthedRequest, res: Response) {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant de dossier invalide.' });
    if (!ResourceModel.deleteFolder(id, req.user!.id)) {
      return res.status(404).json({ error: 'Dossier introuvable.' });
    }
    res.json({ deleted: true });
  },

  uploadDocument(req: AuthedRequest, res: Response) {
    const subjectId = parsePositiveIntId(req.params.subjectId);
    const userId = req.user!.id;
    const file = req.file;
    if (!file) return res.status(400).json({ error: 'Aucun fichier fourni.' });
    if (!subjectId) {
      removeFileSafely(file.path, true);
      return res.status(400).json({ error: 'Identifiant de matière invalide.' });
    }

    const subject = ResourceModel.verifySubjectOwner(subjectId, userId);
    if (!subject) {
      removeFileSafely(file.path, true);
      return res.status(404).json({ error: 'Matière introuvable.' });
    }

    const { maxBytes, allowedExts } = ResourceModel.getUploadPolicy();
    const ext = path.extname(file.originalname).replace('.', '').toLowerCase();
    if (!ext || FORBIDDEN_EXTENSIONS.has(ext) || !allowedExts.has(ext)) {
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
    const rawFolderId = req.body.folder_id ? parsePositiveIntId(req.body.folder_id) : null;
    if (req.body.folder_id && !rawFolderId) {
      removeFileSafely(file.path, true);
      return res.status(400).json({ error: 'Dossier invalide.' });
    }
    if (rawFolderId && !ResourceModel.folderExistsInSubject(rawFolderId, subjectId, userId)) {
      removeFileSafely(file.path, true);
      return res.status(400).json({ error: 'Dossier invalide.' });
    }

    // Never trust client-supplied file.mimetype; derive strictly from verified extension allowlist
    const safeMimeType = SAFE_MIME_BY_EXT[ext] || 'application/octet-stream';

    const { id, record } = ResourceModel.createDocument({
      userId,
      subjectId,
      folderId: rawFolderId,
      originalName: file.originalname.slice(0, 240),
      displayName,
      mimeType: safeMimeType,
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
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant de document invalide.' });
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

    // Prevent folder IDOR: verify target folder belongs to the user and same subject
    if (parsed.data.folder_id !== undefined && parsed.data.folder_id !== null) {
      if (!ResourceModel.folderExistsInSubject(parsed.data.folder_id, Number(existing.subject_id), userId)) {
        return res.status(400).json({ error: 'Dossier cible invalide.' });
      }
    }

    res.json(ResourceModel.updateDocument(id, userId, existing, parsed.data));
  },

  downloadDocument(req: AuthedRequest, res: Response) {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant de document invalide.' });

    const doc = ResourceModel.findDocument(id, req.user!.id);
    if (!doc) return res.status(404).json({ error: 'Document introuvable.' });

    const resolvedPath = path.resolve(UPLOADS_DIR, path.basename(String(doc.storage_filename)));
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: 'Fichier introuvable sur le serveur.' });
    }

    const ext = String(doc.extension || '').toLowerCase();
    const safeMime = SAFE_MIME_BY_EXT[ext] || 'application/octet-stream';
    const allowInline = req.query.inline === 'true' && INLINE_SAFE_EXTS.has(ext);
    const disposition: 'inline' | 'attachment' = allowInline ? 'inline' : 'attachment';

    res.setHeader('Content-Type', safeMime);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    res.setHeader('Content-Disposition', buildContentDisposition(disposition, String(doc.display_name || 'document')));
    fs.createReadStream(resolvedPath).pipe(res);
  },

  deleteDocument(req: AuthedRequest, res: Response) {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant de document invalide.' });
    const storageFilename = ResourceModel.deleteDocument(id, req.user!.id);
    if (!storageFilename) return res.status(404).json({ error: 'Document introuvable.' });
    removeFileSafely(storageFilename);
    res.json({ deleted: true });
  },

  // VIDEOS
  listVideos(req: AuthedRequest, res: Response) {
    const subjectId = parsePositiveIntId(req.params.subjectId);
    if (!subjectId) return res.status(400).json({ error: 'Identifiant de matière invalide.' });
    const userId = req.user!.id;
    if (!ResourceModel.verifySubjectOwner(subjectId, userId)) {
      return res.status(404).json({ error: 'Matière introuvable.' });
    }
    res.json(ResourceModel.listVideos(subjectId, userId));
  },

  createVideo(req: AuthedRequest, res: Response) {
    const subjectId = parsePositiveIntId(req.params.subjectId);
    const userId = req.user!.id;
    const file = req.file;
    if (!subjectId) {
      if (file) removeFileSafely(file.path, true);
      return res.status(400).json({ error: 'Identifiant de matière invalide.' });
    }

    const subject = ResourceModel.verifySubjectOwner(subjectId, userId);
    if (!subject) {
      if (file) removeFileSafely(file.path, true);
      return res.status(404).json({ error: 'Matière introuvable.' });
    }

    const title = String(req.body.title || '').trim().slice(0, 180);
    const description = String(req.body.description || '').trim().slice(0, 600);
    const category = String(req.body.category || 'Cours magistral').trim().slice(0, 60);
    if (title.length < 2) {
      if (file) removeFileSafely(file.path, true);
      return res.status(400).json({ error: 'Veuillez indiquer un titre de vidéo.' });
    }

    if (file) {
      const { maxBytes } = ResourceModel.getUploadPolicy();
      const ext = path.extname(file.originalname).replace('.', '').toLowerCase();
      if (!VIDEO_MIME_BY_EXT[ext]) {
        removeFileSafely(file.path, true);
        return res.status(400).json({ error: 'Format vidéo non pris en charge (mp4, webm, ogg, mov).' });
      }
      if (file.size > maxBytes) {
        removeFileSafely(file.path, true);
        return res.status(400).json({ error: 'La vidéo dépasse la taille maximale autorisée.' });
      }
      const quota = ResourceModel.getUserQuota(userId);
      if (quota && quota.used_bytes + file.size > quota.quota_bytes) {
        removeFileSafely(file.path, true);
        return res.status(400).json({ error: 'Quota de stockage dépassé. Libérez de l’espace ou contactez un administrateur.' });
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
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant de vidéo invalide.' });

    const video = ResourceModel.findUploadedVideo(id, req.user!.id);
    if (!video || !video.storage_filename) return res.status(404).json({ error: 'Vidéo introuvable.' });

    const resolvedPath = path.resolve(UPLOADS_DIR, path.basename(video.storage_filename));
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: 'Fichier vidéo introuvable.' });
    }

    const ext = path.extname(resolvedPath).replace('.', '').toLowerCase();
    res.setHeader('Content-Type', VIDEO_MIME_BY_EXT[ext] || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    res.sendFile(resolvedPath);
  },

  deleteVideo(req: AuthedRequest, res: Response) {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant de vidéo invalide.' });
    const result = ResourceModel.deleteVideo(id, req.user!.id);
    if (!result) return res.status(404).json({ error: 'Vidéo introuvable.' });
    if (result.isUpload && result.storageFilename) {
      removeFileSafely(result.storageFilename);
    }
    res.json({ deleted: true });
  },

  // SAVED LINKS
  listLinks(req: AuthedRequest, res: Response) {
    const subjectId = parsePositiveIntId(req.params.subjectId);
    if (!subjectId) return res.status(400).json({ error: 'Identifiant de matière invalide.' });
    const userId = req.user!.id;
    if (!ResourceModel.verifySubjectOwner(subjectId, userId)) {
      return res.status(404).json({ error: 'Matière introuvable.' });
    }
    res.json(ResourceModel.listLinks(subjectId, userId));
  },

  createLink(req: AuthedRequest, res: Response) {
    const subjectId = parsePositiveIntId(req.params.subjectId);
    if (!subjectId) return res.status(400).json({ error: 'Identifiant de matière invalide.' });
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
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant de lien invalide.' });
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
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant de lien invalide.' });
    if (!ResourceModel.deleteLink(id, req.user!.id)) {
      return res.status(404).json({ error: 'Lien introuvable.' });
    }
    res.json({ deleted: true });
  },

  // FAVORITES, SEARCH & NOTIFICATIONS
  getFavorites(req: AuthedRequest, res: Response) {
    res.json(ResourceModel.getFavorites(req.user!.id));
  },

  search(req: AuthedRequest, res: Response) {
    const q = String(req.query.q || '').trim().slice(0, 120);
    if (!q) {
      return res.json({ semesters: [], units: [], subjects: [], notes: [], documents: [], videos: [], links: [] });
    }
    res.json(ResourceModel.globalSearch(req.user!.id, q));
  },

  listNotifications(req: AuthedRequest, res: Response) {
    res.json(ResourceModel.listNotifications(req.user!.id));
  },

  markNotificationRead(req: AuthedRequest, res: Response) {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant de notification invalide.' });
    ResourceModel.markNotificationRead(id, req.user!.id);
    res.json({ ok: true });
  },

  markAllNotificationsRead(req: AuthedRequest, res: Response) {
    ResourceModel.markAllNotificationsRead(req.user!.id);
    res.json({ ok: true });
  },

  savePushSubscription(req: AuthedRequest, res: Response) {
    const parsed = z
      .object({
        endpoint: z.string().trim().min(8).max(1000),
        keys: z.record(z.string().max(64), z.string().max(512)).optional().default({}),
        enabled: z.boolean().optional().default(true),
      })
      .safeParse(req.body);
    if (!parsed.success || !isSafeHttpUrl(parsed.data.endpoint)) {
      return res.status(400).json({ error: 'Souscription invalide.' });
    }

    const saved = ResourceModel.savePushSubscription(req.user!.id, parsed.data.endpoint, parsed.data.keys, parsed.data.enabled);
    if (!saved) {
      return res.status(409).json({ error: 'Cet appareil est déjà associé à un autre compte.' });
    }
    res.json({ saved: true });
  },
};
