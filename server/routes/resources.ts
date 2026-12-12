import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { createNotification, db, logActivity, UPLOADS_DIR } from '../db.ts';
import { isSafeHttpUrl, requireAuth, type AuthedRequest } from '../auth.ts';

export const resourcesRouter = Router();
resourcesRouter.use(requireAuth);

function getAppUploadPolicy(): { maxBytes: number; allowedExts: Set<string> } {
  const row = db
    .prepare(`SELECT max_file_size_mb, allowed_extensions FROM application_settings WHERE id = 1`)
    .get() as { max_file_size_mb: number; allowed_extensions: string } | undefined;
  const maxMb = row?.max_file_size_mb ?? 25;
  const allowed = (row?.allowed_extensions ?? 'pdf,doc,docx,xls,xlsx,ppt,pptx,txt,png,jpg,jpeg,webp,gif,zip,mp4,webm')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return { maxBytes: maxMb * 1024 * 1024, allowedExts: new Set(allowed) };
}

function recalcUserStorage(userId: number): number {
  const row = db
    .prepare(`
      SELECT
        COALESCE((SELECT SUM(size_bytes) FROM documents WHERE user_id = ?), 0) +
        COALESCE((SELECT SUM(size_bytes) FROM videos WHERE user_id = ? AND source_type = 'upload'), 0) AS total
    `)
    .get(userId, userId) as { total: number };
  const used = Number(row?.total ?? 0);
  db.prepare(`
    INSERT INTO storage_quotas (user_id, used_bytes, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(user_id) DO UPDATE SET used_bytes = excluded.used_bytes, updated_at = datetime('now')
  `).run(userId, used);
  return used;
}

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '');
      cb(null, `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${ext}`);
    },
  }),
  limits: { fileSize: 100 * 1024 * 1024 },
});

function verifySubjectOwner(subjectId: number, userId: number): { id: number; name: string } | null {
  const row = db.prepare(`SELECT id, name FROM subjects WHERE id = ? AND user_id = ?`).get(subjectId, userId) as
    | { id: number; name: string }
    | undefined;
  return row ?? null;
}

function detectVideoPlatform(url: string): { platform: string; thumbnail: string } {
  try {
    const u = new URL(url);
    const host = u.hostname.toLowerCase();
    if (host.includes('youtube.com') || host.includes('youtu.be')) {
      let videoId = '';
      if (host.includes('youtu.be')) {
        videoId = u.pathname.slice(1).split('/')[0];
      } else {
        videoId = u.searchParams.get('v') || u.pathname.split('/').pop() || '';
      }
      const cleanId = videoId.replace(/[^a-zA-Z0-9_-]/g, '');
      return {
        platform: 'youtube',
        thumbnail: cleanId ? `https://i.ytimg.com/vi/${cleanId}/hqdefault.jpg` : '',
      };
    }
    if (host.includes('vimeo.com')) {
      return { platform: 'vimeo', thumbnail: '' };
    }
  } catch {
    // ignore
  }
  return { platform: 'other', thumbnail: '' };
}

// ======================= NOTES =======================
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

resourcesRouter.get('/subjects/:subjectId/notes', (req: AuthedRequest, res) => {
  const subjectId = Number(req.params.subjectId);
  const userId = req.user!.id;
  if (!verifySubjectOwner(subjectId, userId)) return res.status(404).json({ error: 'Matière introuvable.' });

  const archived = req.query.archived === 'true' ? 1 : 0;
  const rows = db
    .prepare(`
      SELECT * FROM notes
      WHERE subject_id = ? AND user_id = ? AND is_archived = ?
      ORDER BY is_pinned DESC, updated_at DESC
    `)
    .all(subjectId, userId, archived);
  res.json(rows);
});

resourcesRouter.post('/subjects/:subjectId/notes', (req: AuthedRequest, res) => {
  const subjectId = Number(req.params.subjectId);
  const userId = req.user!.id;
  const subject = verifySubjectOwner(subjectId, userId);
  if (!subject) return res.status(404).json({ error: 'Matière introuvable.' });

  const parsed = noteSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Contenu de note invalide.' });

  // Sanitize URLs inside blocks
  const safeBlocks = parsed.data.blocks.map((b) => ({
    ...b,
    url: b.url && (isSafeHttpUrl(b.url) || b.url.startsWith('/api/documents/')) ? b.url : '',
  }));

  const plainText = extractPlainText(safeBlocks);
  const result = db
    .prepare(`
      INSERT INTO notes (user_id, subject_id, title, content_json, plain_text, category, is_pinned)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      userId,
      subjectId,
      parsed.data.title,
      JSON.stringify(safeBlocks),
      plainText,
      parsed.data.category,
      parsed.data.is_pinned ? 1 : 0
    );
  const id = Number(result.lastInsertRowid);

  db.prepare(`UPDATE subjects SET updated_at = datetime('now') WHERE id = ?`).run(subjectId);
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

  res.status(201).json(db.prepare(`SELECT * FROM notes WHERE id = ?`).get(id));
});

resourcesRouter.patch('/notes/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const existing = db.prepare(`SELECT * FROM notes WHERE id = ? AND user_id = ?`).get(id, userId) as
    | Record<string, string | number | null>
    | undefined;
  if (!existing) return res.status(404).json({ error: 'Note introuvable.' });

  const parsed = noteSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });

  // Optimistic concurrency conflict detection for offline sync
  if (
    parsed.data.expected_version !== undefined &&
    Number(existing.version) !== parsed.data.expected_version
  ) {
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

  db.prepare(`
    UPDATE notes
    SET title = ?, content_json = ?, plain_text = ?, category = ?,
        is_pinned = ?, is_archived = ?, version = version + 1, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(
    parsed.data.title ?? existing.title,
    contentJson,
    plainText,
    parsed.data.category ?? existing.category,
    parsed.data.is_pinned !== undefined ? (parsed.data.is_pinned ? 1 : 0) : existing.is_pinned,
    parsed.data.is_archived !== undefined ? (parsed.data.is_archived ? 1 : 0) : existing.is_archived,
    id,
    userId
  );

  db.prepare(`UPDATE subjects SET updated_at = datetime('now') WHERE id = ?`).run(Number(existing.subject_id));
  res.json(db.prepare(`SELECT * FROM notes WHERE id = ?`).get(id));
});

resourcesRouter.delete('/notes/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const info = db.prepare(`DELETE FROM notes WHERE id = ? AND user_id = ?`).run(id, userId);
  if (!info.changes) return res.status(404).json({ error: 'Note introuvable.' });
  res.json({ deleted: true });
});

// ======================= FOLDERS & DOCUMENTS =======================
resourcesRouter.get('/subjects/:subjectId/documents', (req: AuthedRequest, res) => {
  const subjectId = Number(req.params.subjectId);
  const userId = req.user!.id;
  if (!verifySubjectOwner(subjectId, userId)) return res.status(404).json({ error: 'Matière introuvable.' });

  const folders = db
    .prepare(`SELECT * FROM folders WHERE subject_id = ? AND user_id = ? ORDER BY name ASC`)
    .all(subjectId, userId);
  const documents = db
    .prepare(`
      SELECT id, subject_id, folder_id, original_name, display_name, mime_type, extension,
             size_bytes, description, is_important, is_flagged, created_at, updated_at
      FROM documents
      WHERE subject_id = ? AND user_id = ?
      ORDER BY is_important DESC, created_at DESC
    `)
    .all(subjectId, userId);

  res.json({ folders, documents });
});

resourcesRouter.post('/subjects/:subjectId/folders', (req: AuthedRequest, res) => {
  const subjectId = Number(req.params.subjectId);
  const userId = req.user!.id;
  if (!verifySubjectOwner(subjectId, userId)) return res.status(404).json({ error: 'Matière introuvable.' });

  const parsed = z.object({ name: z.string().trim().min(1).max(100) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Nom de dossier invalide.' });

  const result = db
    .prepare(`INSERT INTO folders (user_id, subject_id, name) VALUES (?, ?, ?)`)
    .run(userId, subjectId, parsed.data.name);
  res.status(201).json(db.prepare(`SELECT * FROM folders WHERE id = ?`).get(Number(result.lastInsertRowid)));
});

resourcesRouter.delete('/folders/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const info = db.prepare(`DELETE FROM folders WHERE id = ? AND user_id = ?`).run(id, userId);
  if (!info.changes) return res.status(404).json({ error: 'Dossier introuvable.' });
  res.json({ deleted: true });
});

resourcesRouter.post('/subjects/:subjectId/documents', upload.single('file'), (req: AuthedRequest, res) => {
  const subjectId = Number(req.params.subjectId);
  const userId = req.user!.id;
  const file = req.file;
  if (!file) return res.status(400).json({ error: 'Aucun fichier fourni.' });

  const cleanup = () => {
    try {
      fs.unlinkSync(file.path);
    } catch {
      // ignore
    }
  };

  const subject = verifySubjectOwner(subjectId, userId);
  if (!subject) {
    cleanup();
    return res.status(404).json({ error: 'Matière introuvable.' });
  }

  const { maxBytes, allowedExts } = getAppUploadPolicy();
  const ext = path.extname(file.originalname).replace('.', '').toLowerCase();
  if (!ext || !allowedExts.has(ext)) {
    cleanup();
    return res.status(400).json({ error: `Format de fichier « .${ext || '?'} » non autorisé.` });
  }
  if (file.size > maxBytes) {
    cleanup();
    return res.status(400).json({ error: `Le fichier dépasse la taille maximale autorisée (${Math.round(maxBytes / 1048576)} Mo).` });
  }

  const quota = db.prepare(`SELECT quota_bytes, used_bytes FROM storage_quotas WHERE user_id = ?`).get(userId) as
    | { quota_bytes: number; used_bytes: number }
    | undefined;
  if (quota && quota.used_bytes + file.size > quota.quota_bytes) {
    cleanup();
    return res.status(400).json({ error: 'Quota de stockage dépassé. Libérez de l’espace ou contactez un administrateur.' });
  }

  const displayName = String(req.body.display_name || file.originalname).trim().slice(0, 180) || file.originalname;
  const description = String(req.body.description || '').trim().slice(0, 500);
  const folderId = req.body.folder_id ? Number(req.body.folder_id) : null;
  if (folderId) {
    const validFolder = db
      .prepare(`SELECT id FROM folders WHERE id = ? AND subject_id = ? AND user_id = ?`)
      .get(folderId, subjectId, userId);
    if (!validFolder) {
      cleanup();
      return res.status(400).json({ error: 'Dossier invalide.' });
    }
  }

  const result = db
    .prepare(`
      INSERT INTO documents (user_id, subject_id, folder_id, original_name, display_name, mime_type, extension, size_bytes, storage_filename, description)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      userId,
      subjectId,
      folderId,
      file.originalname.slice(0, 240),
      displayName,
      file.mimetype || 'application/octet-stream',
      ext,
      file.size,
      file.filename,
      description
    );
  const id = Number(result.lastInsertRowid);
  recalcUserStorage(userId);
  db.prepare(`UPDATE subjects SET updated_at = datetime('now') WHERE id = ?`).run(subjectId);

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

  res.status(201).json(
    db
      .prepare(`
        SELECT id, subject_id, folder_id, original_name, display_name, mime_type, extension,
               size_bytes, description, is_important, is_flagged, created_at, updated_at
        FROM documents WHERE id = ?
      `)
      .get(id)
  );
});

resourcesRouter.patch('/documents/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const existing = db.prepare(`SELECT * FROM documents WHERE id = ? AND user_id = ?`).get(id, userId) as
    | Record<string, string | number | null>
    | undefined;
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

  db.prepare(`
    UPDATE documents
    SET display_name = ?, description = ?, folder_id = ?, is_important = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(
    parsed.data.display_name ?? existing.display_name,
    parsed.data.description ?? existing.description,
    parsed.data.folder_id !== undefined ? parsed.data.folder_id : existing.folder_id,
    parsed.data.is_important !== undefined ? (parsed.data.is_important ? 1 : 0) : existing.is_important,
    id,
    userId
  );

  res.json(
    db
      .prepare(`
        SELECT id, subject_id, folder_id, original_name, display_name, mime_type, extension,
               size_bytes, description, is_important, is_flagged, created_at, updated_at
        FROM documents WHERE id = ?
      `)
      .get(id)
  );
});

resourcesRouter.get('/documents/:id/download', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  // Privacy rule: only the owner can download/preview their personal documents
  const doc = db.prepare(`SELECT * FROM documents WHERE id = ? AND user_id = ?`).get(id, userId) as
    | { storage_filename: string; display_name: string; mime_type: string; extension: string }
    | undefined;
  if (!doc) return res.status(404).json({ error: 'Document introuvable.' });

  const resolvedPath = path.resolve(UPLOADS_DIR, path.basename(doc.storage_filename));
  if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
    return res.status(404).json({ error: 'Fichier introuvable sur le serveur.' });
  }

  const inline = req.query.inline === 'true';
  const safeName = doc.display_name.replace(/["\r\n]/g, '');
  res.setHeader('Content-Type', doc.mime_type || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`);
  fs.createReadStream(resolvedPath).pipe(res);
});

resourcesRouter.delete('/documents/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const doc = db.prepare(`SELECT storage_filename FROM documents WHERE id = ? AND user_id = ?`).get(id, userId) as
    | { storage_filename: string }
    | undefined;
  if (!doc) return res.status(404).json({ error: 'Document introuvable.' });

  db.prepare(`DELETE FROM documents WHERE id = ? AND user_id = ?`).run(id, userId);
  const resolvedPath = path.resolve(UPLOADS_DIR, path.basename(doc.storage_filename));
  if (resolvedPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolvedPath)) {
    try {
      fs.unlinkSync(resolvedPath);
    } catch {
      // ignore
    }
  }
  recalcUserStorage(userId);
  res.json({ deleted: true });
});

// ======================= VIDEOS =======================
resourcesRouter.get('/subjects/:subjectId/videos', (req: AuthedRequest, res) => {
  const subjectId = Number(req.params.subjectId);
  const userId = req.user!.id;
  if (!verifySubjectOwner(subjectId, userId)) return res.status(404).json({ error: 'Matière introuvable.' });

  const videos = db
    .prepare(`SELECT * FROM videos WHERE subject_id = ? AND user_id = ? ORDER BY created_at DESC`)
    .all(subjectId, userId);
  res.json(videos);
});

resourcesRouter.post('/subjects/:subjectId/videos', upload.single('file'), (req: AuthedRequest, res) => {
  const subjectId = Number(req.params.subjectId);
  const userId = req.user!.id;
  const file = req.file;
  const cleanup = () => {
    if (file) {
      try {
        fs.unlinkSync(file.path);
      } catch {
        // ignore
      }
    }
  };

  const subject = verifySubjectOwner(subjectId, userId);
  if (!subject) {
    cleanup();
    return res.status(404).json({ error: 'Matière introuvable.' });
  }

  const title = String(req.body.title || '').trim();
  const description = String(req.body.description || '').trim().slice(0, 600);
  const category = String(req.body.category || 'Cours magistral').trim().slice(0, 60);

  if (title.length < 2) {
    cleanup();
    return res.status(400).json({ error: 'Veuillez indiquer un titre de vidéo.' });
  }

  if (file) {
    const { maxBytes } = getAppUploadPolicy();
    const ext = path.extname(file.originalname).replace('.', '').toLowerCase();
    if (!['mp4', 'webm', 'ogg', 'mov'].includes(ext)) {
      cleanup();
      return res.status(400).json({ error: 'Format vidéo non pris en charge (mp4, webm, ogg, mov).' });
    }
    if (file.size > maxBytes) {
      cleanup();
      return res.status(400).json({ error: 'La vidéo dépasse la taille maximale autorisée.' });
    }
    const result = db
      .prepare(`
        INSERT INTO videos (user_id, subject_id, title, description, source_type, storage_filename, platform, category, size_bytes)
        VALUES (?, ?, ?, ?, 'upload', ?, 'direct', ?, ?)
      `)
      .run(userId, subjectId, title, description, file.filename, category, file.size);
    recalcUserStorage(userId);
    const id = Number(result.lastInsertRowid);
    logActivity({
      userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'create',
      entityType: 'video',
      entityId: id,
      details: `Vidéo personnelle « ${title} » ajoutée dans ${subject.name}`,
    });
    return res.status(201).json(db.prepare(`SELECT * FROM videos WHERE id = ?`).get(id));
  }

  const rawUrl = String(req.body.url || '').trim();
  if (!isSafeHttpUrl(rawUrl)) {
    return res.status(400).json({ error: 'URL de vidéo invalide (http:// ou https:// requis).' });
  }
  const { platform, thumbnail } = detectVideoPlatform(rawUrl);

  const result = db
    .prepare(`
      INSERT INTO videos (user_id, subject_id, title, description, source_type, url, platform, thumbnail_url, category)
      VALUES (?, ?, ?, ?, 'url', ?, ?, ?, ?)
    `)
    .run(userId, subjectId, title, description, rawUrl, platform, thumbnail, category);
  const id = Number(result.lastInsertRowid);

  db.prepare(`UPDATE subjects SET updated_at = datetime('now') WHERE id = ?`).run(subjectId);
  logActivity({
    userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'create',
    entityType: 'video',
    entityId: id,
    details: `Vidéo « ${title} » ajoutée dans ${subject.name}`,
  });

  res.status(201).json(db.prepare(`SELECT * FROM videos WHERE id = ?`).get(id));
});

resourcesRouter.get('/videos/:id/stream', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const video = db
    .prepare(`SELECT storage_filename FROM videos WHERE id = ? AND user_id = ? AND source_type = 'upload'`)
    .get(id, userId) as { storage_filename: string } | undefined;
  if (!video || !video.storage_filename) return res.status(404).json({ error: 'Vidéo introuvable.' });

  const resolvedPath = path.resolve(UPLOADS_DIR, path.basename(video.storage_filename));
  if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
    return res.status(404).json({ error: 'Fichier vidéo introuvable.' });
  }
  res.sendFile(resolvedPath);
});

resourcesRouter.delete('/videos/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const video = db
    .prepare(`SELECT storage_filename, source_type FROM videos WHERE id = ? AND user_id = ?`)
    .get(id, userId) as { storage_filename: string; source_type: string } | undefined;
  if (!video) return res.status(404).json({ error: 'Vidéo introuvable.' });

  db.prepare(`DELETE FROM videos WHERE id = ? AND user_id = ?`).run(id, userId);
  if (video.source_type === 'upload' && video.storage_filename) {
    const resolvedPath = path.resolve(UPLOADS_DIR, path.basename(video.storage_filename));
    if (resolvedPath.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolvedPath)) {
      try {
        fs.unlinkSync(resolvedPath);
      } catch {
        // ignore
      }
    }
    recalcUserStorage(userId);
  }
  res.json({ deleted: true });
});

// ======================= SAVED LINKS =======================
const linkSchema = z.object({
  title: z.string().trim().min(1).max(160),
  url: z.string().trim().min(4).max(2000),
  description: z.string().max(500).optional().default(''),
  category: z.string().trim().min(1).max(60).optional().default('Référence'),
});

resourcesRouter.get('/subjects/:subjectId/links', (req: AuthedRequest, res) => {
  const subjectId = Number(req.params.subjectId);
  const userId = req.user!.id;
  if (!verifySubjectOwner(subjectId, userId)) return res.status(404).json({ error: 'Matière introuvable.' });

  const links = db
    .prepare(`SELECT * FROM saved_links WHERE subject_id = ? AND user_id = ? ORDER BY created_at DESC`)
    .all(subjectId, userId);
  res.json(links);
});

resourcesRouter.post('/subjects/:subjectId/links', (req: AuthedRequest, res) => {
  const subjectId = Number(req.params.subjectId);
  const userId = req.user!.id;
  const subject = verifySubjectOwner(subjectId, userId);
  if (!subject) return res.status(404).json({ error: 'Matière introuvable.' });

  const parsed = linkSchema.safeParse(req.body);
  if (!parsed.success || !isSafeHttpUrl(parsed.data.url)) {
    return res.status(400).json({ error: 'Lien invalide (URL http:// ou https:// requise).' });
  }

  const domain = new URL(parsed.data.url).hostname.replace(/^www\./, '');
  const result = db
    .prepare(`
      INSERT INTO saved_links (user_id, subject_id, title, url, description, category, domain)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(userId, subjectId, parsed.data.title, parsed.data.url, parsed.data.description, parsed.data.category, domain);
  const id = Number(result.lastInsertRowid);

  db.prepare(`UPDATE subjects SET updated_at = datetime('now') WHERE id = ?`).run(subjectId);
  logActivity({
    userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'create',
    entityType: 'saved_link',
    entityId: id,
    details: `Lien « ${parsed.data.title} » ajouté dans ${subject.name}`,
  });

  res.status(201).json(db.prepare(`SELECT * FROM saved_links WHERE id = ?`).get(id));
});

resourcesRouter.patch('/links/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const existing = db.prepare(`SELECT * FROM saved_links WHERE id = ? AND user_id = ?`).get(id, userId) as
    | Record<string, string | number | null>
    | undefined;
  if (!existing) return res.status(404).json({ error: 'Lien introuvable.' });

  const parsed = linkSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });
  if (parsed.data.url && !isSafeHttpUrl(parsed.data.url)) {
    return res.status(400).json({ error: 'URL invalide.' });
  }

  const nextUrl = parsed.data.url ?? String(existing.url);
  const domain = new URL(nextUrl).hostname.replace(/^www\./, '');
  db.prepare(`
    UPDATE saved_links
    SET title = ?, url = ?, description = ?, category = ?, domain = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(
    parsed.data.title ?? existing.title,
    nextUrl,
    parsed.data.description ?? existing.description,
    parsed.data.category ?? existing.category,
    domain,
    id,
    userId
  );

  res.json(db.prepare(`SELECT * FROM saved_links WHERE id = ?`).get(id));
});

resourcesRouter.delete('/links/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const info = db.prepare(`DELETE FROM saved_links WHERE id = ? AND user_id = ?`).run(id, userId);
  if (!info.changes) return res.status(404).json({ error: 'Lien introuvable.' });
  res.json({ deleted: true });
});

// ======================= FAVORITES & GLOBAL SEARCH =======================
resourcesRouter.get('/favorites', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const subjects = db
    .prepare(`
      SELECT s.*, tu.code AS tu_code, sem.name AS semester_name
      FROM subjects s
      JOIN teaching_units tu ON tu.id = s.teaching_unit_id
      JOIN semesters sem ON sem.id = tu.semester_id
      WHERE s.user_id = ? AND s.is_favorite = 1 AND s.is_archived = 0
      ORDER BY s.updated_at DESC
    `)
    .all(userId);

  const pinnedNotes = db
    .prepare(`
      SELECT n.id, n.subject_id, n.title, n.category, n.updated_at, s.name AS subject_name, s.color AS subject_color
      FROM notes n
      JOIN subjects s ON s.id = n.subject_id
      WHERE n.user_id = ? AND n.is_pinned = 1 AND n.is_archived = 0
      ORDER BY n.updated_at DESC
    `)
    .all(userId);

  const importantDocuments = db
    .prepare(`
      SELECT d.id, d.subject_id, d.display_name, d.extension, d.size_bytes, d.created_at, s.name AS subject_name
      FROM documents d
      JOIN subjects s ON s.id = d.subject_id
      WHERE d.user_id = ? AND d.is_important = 1
      ORDER BY d.created_at DESC
    `)
    .all(userId);

  res.json({ subjects, pinnedNotes, importantDocuments });
});

resourcesRouter.get('/search', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const q = String(req.query.q || '').trim();
  if (!q) {
    return res.json({ semesters: [], units: [], subjects: [], notes: [], documents: [], videos: [], links: [] });
  }
  const like = `%${q}%`;

  const semesters = db
    .prepare(`SELECT id, name, description, period_start, period_end FROM semesters WHERE user_id = ? AND (name LIKE ? OR description LIKE ?) LIMIT 10`)
    .all(userId, like, like);
  const units = db
    .prepare(`SELECT id, code, title, description, semester_id FROM teaching_units WHERE user_id = ? AND (code LIKE ? OR title LIKE ? OR description LIKE ?) LIMIT 10`)
    .all(userId, like, like, like);
  const subjects = db
    .prepare(`
      SELECT s.id, s.name, s.code, s.teacher, s.color, sem.name AS semester_name
      FROM subjects s
      JOIN teaching_units tu ON tu.id = s.teaching_unit_id
      JOIN semesters sem ON sem.id = tu.semester_id
      WHERE s.user_id = ? AND (s.name LIKE ? OR s.code LIKE ? OR s.description LIKE ? OR s.teacher LIKE ?)
      LIMIT 15
    `)
    .all(userId, like, like, like, like);
  const notes = db
    .prepare(`
      SELECT n.id, n.subject_id, n.title, n.category, n.updated_at, s.name AS subject_name
      FROM notes n JOIN subjects s ON s.id = n.subject_id
      WHERE n.user_id = ? AND (n.title LIKE ? OR n.plain_text LIKE ? OR n.category LIKE ?)
      LIMIT 15
    `)
    .all(userId, like, like, like);
  const documents = db
    .prepare(`
      SELECT d.id, d.subject_id, d.display_name, d.extension, d.size_bytes, s.name AS subject_name
      FROM documents d JOIN subjects s ON s.id = d.subject_id
      WHERE d.user_id = ? AND (d.display_name LIKE ? OR d.description LIKE ? OR d.extension LIKE ?)
      LIMIT 15
    `)
    .all(userId, like, like, like);
  const videos = db
    .prepare(`
      SELECT v.id, v.subject_id, v.title, v.category, v.platform, s.name AS subject_name
      FROM videos v JOIN subjects s ON s.id = v.subject_id
      WHERE v.user_id = ? AND (v.title LIKE ? OR v.description LIKE ? OR v.category LIKE ?)
      LIMIT 15
    `)
    .all(userId, like, like, like);
  const links = db
    .prepare(`
      SELECT l.id, l.subject_id, l.title, l.url, l.domain, l.category, s.name AS subject_name
      FROM saved_links l JOIN subjects s ON s.id = l.subject_id
      WHERE l.user_id = ? AND (l.title LIKE ? OR l.url LIKE ? OR l.description LIKE ?)
      LIMIT 15
    `)
    .all(userId, like, like, like);

  res.json({ semesters, units, subjects, notes, documents, videos, links });
});

// ======================= NOTIFICATIONS & PUSH =======================
resourcesRouter.get('/notifications', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const items = db
    .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60`)
    .all(userId);
  const unread = db
    .prepare(`SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0`)
    .get(userId) as { count: number };
  res.json({ items, unreadCount: unread.count });
});

resourcesRouter.patch('/notifications/:id/read', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(id, userId);
  res.json({ ok: true });
});

resourcesRouter.post('/notifications/read-all', (req: AuthedRequest, res) => {
  db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(req.user!.id);
  res.json({ ok: true });
});

resourcesRouter.post('/notifications/push-subscription', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const parsed = z
    .object({
      endpoint: z.string().min(4).max(1000),
      keys: z.record(z.string(), z.string()).optional().default({}),
      enabled: z.boolean().optional().default(true),
    })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Souscription invalide.' });

  db.prepare(`
    INSERT INTO push_subscriptions (user_id, endpoint, keys_json, enabled)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET enabled = excluded.enabled, keys_json = excluded.keys_json
  `).run(userId, parsed.data.endpoint, JSON.stringify(parsed.data.keys), parsed.data.enabled ? 1 : 0);

  res.json({ saved: true });
});
