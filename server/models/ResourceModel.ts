import { db } from './database.ts';
import { escapeLikePattern } from '../middlewares/authMiddleware.ts';

type DbRow = Record<string, string | number | null>;

const FORBIDDEN_EXTENSIONS = new Set([
  'html', 'htm', 'xhtml', 'svg', 'svgz', 'xml', 'js', 'mjs', 'cjs', 'jsx',
  'ts', 'tsx', 'php', 'phtml', 'asp', 'aspx', 'jsp', 'exe', 'dll', 'bat',
  'cmd', 'sh', 'bash', 'ps1', 'msi', 'jar', 'vbs', 'scr', 'com',
]);

export const ResourceModel = {
  getUploadPolicy(): { maxBytes: number; allowedExts: Set<string> } {
    const row = db
      .prepare(`SELECT max_file_size_mb, allowed_extensions FROM application_settings WHERE id = 1`)
      .get() as { max_file_size_mb: number; allowed_extensions: string } | undefined;
    const maxMb = row?.max_file_size_mb ?? 25;
    const allowed = (row?.allowed_extensions ?? 'pdf,doc,docx,xls,xlsx,ppt,pptx,txt,png,jpg,jpeg,webp,gif,zip,mp4,webm')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter((e) => Boolean(e) && !FORBIDDEN_EXTENSIONS.has(e));
    return { maxBytes: maxMb * 1024 * 1024, allowedExts: new Set(allowed) };
  },

  recalcUserStorage(userId: number): number {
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
  },

  getUserQuota(userId: number) {
    return db.prepare(`SELECT quota_bytes, used_bytes FROM storage_quotas WHERE user_id = ?`).get(userId) as
      | { quota_bytes: number; used_bytes: number }
      | undefined;
  },

  verifySubjectOwner(subjectId: number, userId: number): { id: number; name: string } | null {
    const row = db.prepare(`SELECT id, name FROM subjects WHERE id = ? AND user_id = ?`).get(subjectId, userId) as
      | { id: number; name: string }
      | undefined;
    return row ?? null;
  },

  touchSubject(subjectId: number): void {
    db.prepare(`UPDATE subjects SET updated_at = datetime('now') WHERE id = ?`).run(subjectId);
  },

  // NOTES
  listNotes(subjectId: number, userId: number, archived: boolean) {
    return db
      .prepare(`
        SELECT * FROM notes
        WHERE subject_id = ? AND user_id = ? AND is_archived = ?
        ORDER BY is_pinned DESC, updated_at DESC
      `)
      .all(subjectId, userId, archived ? 1 : 0);
  },

  createNote(input: {
    userId: number;
    subjectId: number;
    title: string;
    contentJson: string;
    plainText: string;
    category: string;
    isPinned: boolean;
  }) {
    const result = db
      .prepare(`
        INSERT INTO notes (user_id, subject_id, title, content_json, plain_text, category, is_pinned)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        input.userId,
        input.subjectId,
        input.title,
        input.contentJson,
        input.plainText,
        input.category,
        input.isPinned ? 1 : 0
      );
    const id = Number(result.lastInsertRowid);
    ResourceModel.touchSubject(input.subjectId);
    return { id, record: db.prepare(`SELECT * FROM notes WHERE id = ?`).get(id) };
  },

  findNote(id: number, userId: number): DbRow | undefined {
    return db.prepare(`SELECT * FROM notes WHERE id = ? AND user_id = ?`).get(id, userId) as DbRow | undefined;
  },

  updateNote(
    id: number,
    userId: number,
    existing: DbRow,
    data: {
      title?: string;
      contentJson: string;
      plainText: string;
      category?: string;
      is_pinned?: boolean;
      is_archived?: boolean;
    }
  ) {
    db.prepare(`
      UPDATE notes
      SET title = ?, content_json = ?, plain_text = ?, category = ?,
          is_pinned = ?, is_archived = ?, version = version + 1, updated_at = datetime('now')
      WHERE id = ? AND user_id = ?
    `).run(
      data.title ?? existing.title,
      data.contentJson,
      data.plainText,
      data.category ?? existing.category,
      data.is_pinned !== undefined ? (data.is_pinned ? 1 : 0) : existing.is_pinned,
      data.is_archived !== undefined ? (data.is_archived ? 1 : 0) : existing.is_archived,
      id,
      userId
    );
    ResourceModel.touchSubject(Number(existing.subject_id));
    return db.prepare(`SELECT * FROM notes WHERE id = ?`).get(id);
  },

  deleteNote(id: number, userId: number): boolean {
    const info = db.prepare(`DELETE FROM notes WHERE id = ? AND user_id = ?`).run(id, userId);
    return Number(info.changes) > 0;
  },

  // FOLDERS & DOCUMENTS
  listFoldersAndDocuments(subjectId: number, userId: number) {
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
    return { folders, documents };
  },

  createFolder(userId: number, subjectId: number, name: string) {
    const result = db
      .prepare(`INSERT INTO folders (user_id, subject_id, name) VALUES (?, ?, ?)`)
      .run(userId, subjectId, name);
    return db.prepare(`SELECT * FROM folders WHERE id = ?`).get(Number(result.lastInsertRowid));
  },

  folderExistsInSubject(folderId: number, subjectId: number, userId: number): boolean {
    return Boolean(
      db.prepare(`SELECT id FROM folders WHERE id = ? AND subject_id = ? AND user_id = ?`).get(folderId, subjectId, userId)
    );
  },

  deleteFolder(id: number, userId: number): boolean {
    const info = db.prepare(`DELETE FROM folders WHERE id = ? AND user_id = ?`).run(id, userId);
    return Number(info.changes) > 0;
  },

  createDocument(input: {
    userId: number;
    subjectId: number;
    folderId: number | null;
    originalName: string;
    displayName: string;
    mimeType: string;
    extension: string;
    sizeBytes: number;
    storageFilename: string;
    description: string;
  }) {
    const result = db
      .prepare(`
        INSERT INTO documents (user_id, subject_id, folder_id, original_name, display_name, mime_type, extension, size_bytes, storage_filename, description)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        input.userId,
        input.subjectId,
        input.folderId,
        input.originalName,
        input.displayName,
        input.mimeType,
        input.extension,
        input.sizeBytes,
        input.storageFilename,
        input.description
      );
    const id = Number(result.lastInsertRowid);
    ResourceModel.recalcUserStorage(input.userId);
    ResourceModel.touchSubject(input.subjectId);
    const record = db
      .prepare(`
        SELECT id, subject_id, folder_id, original_name, display_name, mime_type, extension,
               size_bytes, description, is_important, is_flagged, created_at, updated_at
        FROM documents WHERE id = ?
      `)
      .get(id);
    return { id, record };
  },

  findDocument(id: number, userId: number): DbRow | undefined {
    return db.prepare(`SELECT * FROM documents WHERE id = ? AND user_id = ?`).get(id, userId) as DbRow | undefined;
  },

  updateDocument(
    id: number,
    userId: number,
    existing: DbRow,
    data: { display_name?: string; description?: string; folder_id?: number | null; is_important?: boolean }
  ) {
    db.prepare(`
      UPDATE documents
      SET display_name = ?, description = ?, folder_id = ?, is_important = ?, updated_at = datetime('now')
      WHERE id = ? AND user_id = ?
    `).run(
      data.display_name ?? existing.display_name,
      data.description ?? existing.description,
      data.folder_id !== undefined ? data.folder_id : existing.folder_id,
      data.is_important !== undefined ? (data.is_important ? 1 : 0) : existing.is_important,
      id,
      userId
    );
    return db
      .prepare(`
        SELECT id, subject_id, folder_id, original_name, display_name, mime_type, extension,
               size_bytes, description, is_important, is_flagged, created_at, updated_at
        FROM documents WHERE id = ?
      `)
      .get(id);
  },

  deleteDocument(id: number, userId: number): string | null {
    const doc = db.prepare(`SELECT storage_filename FROM documents WHERE id = ? AND user_id = ?`).get(id, userId) as
      | { storage_filename: string }
      | undefined;
    if (!doc) return null;
    db.prepare(`DELETE FROM documents WHERE id = ? AND user_id = ?`).run(id, userId);
    ResourceModel.recalcUserStorage(userId);
    return doc.storage_filename;
  },

  // VIDEOS
  listVideos(subjectId: number, userId: number) {
    return db
      .prepare(`SELECT * FROM videos WHERE subject_id = ? AND user_id = ? ORDER BY created_at DESC`)
      .all(subjectId, userId);
  },

  createUploadedVideo(input: {
    userId: number;
    subjectId: number;
    title: string;
    description: string;
    storageFilename: string;
    category: string;
    sizeBytes: number;
  }) {
    const result = db
      .prepare(`
        INSERT INTO videos (user_id, subject_id, title, description, source_type, storage_filename, platform, category, size_bytes)
        VALUES (?, ?, ?, ?, 'upload', ?, 'direct', ?, ?)
      `)
      .run(
        input.userId,
        input.subjectId,
        input.title,
        input.description,
        input.storageFilename,
        input.category,
        input.sizeBytes
      );
    ResourceModel.recalcUserStorage(input.userId);
    const id = Number(result.lastInsertRowid);
    return { id, record: db.prepare(`SELECT * FROM videos WHERE id = ?`).get(id) };
  },

  createUrlVideo(input: {
    userId: number;
    subjectId: number;
    title: string;
    description: string;
    url: string;
    platform: string;
    thumbnailUrl: string;
    category: string;
  }) {
    const result = db
      .prepare(`
        INSERT INTO videos (user_id, subject_id, title, description, source_type, url, platform, thumbnail_url, category)
        VALUES (?, ?, ?, ?, 'url', ?, ?, ?, ?)
      `)
      .run(
        input.userId,
        input.subjectId,
        input.title,
        input.description,
        input.url,
        input.platform,
        input.thumbnailUrl,
        input.category
      );
    const id = Number(result.lastInsertRowid);
    ResourceModel.touchSubject(input.subjectId);
    return { id, record: db.prepare(`SELECT * FROM videos WHERE id = ?`).get(id) };
  },

  findUploadedVideo(id: number, userId: number) {
    return db
      .prepare(`SELECT storage_filename FROM videos WHERE id = ? AND user_id = ? AND source_type = 'upload'`)
      .get(id, userId) as { storage_filename: string } | undefined;
  },

  deleteVideo(id: number, userId: number): { storageFilename: string | null; isUpload: boolean } | null {
    const video = db
      .prepare(`SELECT storage_filename, source_type FROM videos WHERE id = ? AND user_id = ?`)
      .get(id, userId) as { storage_filename: string; source_type: string } | undefined;
    if (!video) return null;
    db.prepare(`DELETE FROM videos WHERE id = ? AND user_id = ?`).run(id, userId);
    const isUpload = video.source_type === 'upload';
    if (isUpload) ResourceModel.recalcUserStorage(userId);
    return { storageFilename: video.storage_filename || null, isUpload };
  },

  // SAVED LINKS
  listLinks(subjectId: number, userId: number) {
    return db
      .prepare(`SELECT * FROM saved_links WHERE subject_id = ? AND user_id = ? ORDER BY created_at DESC`)
      .all(subjectId, userId);
  },

  createLink(input: {
    userId: number;
    subjectId: number;
    title: string;
    url: string;
    description: string;
    category: string;
    domain: string;
  }) {
    const result = db
      .prepare(`
        INSERT INTO saved_links (user_id, subject_id, title, url, description, category, domain)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(input.userId, input.subjectId, input.title, input.url, input.description, input.category, input.domain);
    const id = Number(result.lastInsertRowid);
    ResourceModel.touchSubject(input.subjectId);
    return { id, record: db.prepare(`SELECT * FROM saved_links WHERE id = ?`).get(id) };
  },

  findLink(id: number, userId: number): DbRow | undefined {
    return db.prepare(`SELECT * FROM saved_links WHERE id = ? AND user_id = ?`).get(id, userId) as DbRow | undefined;
  },

  updateLink(
    id: number,
    userId: number,
    existing: DbRow,
    data: { title?: string; url: string; description?: string; category?: string; domain: string }
  ) {
    db.prepare(`
      UPDATE saved_links
      SET title = ?, url = ?, description = ?, category = ?, domain = ?, updated_at = datetime('now')
      WHERE id = ? AND user_id = ?
    `).run(
      data.title ?? existing.title,
      data.url,
      data.description ?? existing.description,
      data.category ?? existing.category,
      data.domain,
      id,
      userId
    );
    return db.prepare(`SELECT * FROM saved_links WHERE id = ?`).get(id);
  },

  deleteLink(id: number, userId: number): boolean {
    const info = db.prepare(`DELETE FROM saved_links WHERE id = ? AND user_id = ?`).run(id, userId);
    return Number(info.changes) > 0;
  },

  // FAVORITES, SEARCH & NOTIFICATIONS
  getFavorites(userId: number) {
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

    return { subjects, pinnedNotes, importantDocuments };
  },

  globalSearch(userId: number, query: string) {
    const like = `%${escapeLikePattern(query)}%`;
    const semesters = db
      .prepare(`SELECT id, name, description, period_start, period_end FROM semesters WHERE user_id = ? AND (name LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\') LIMIT 10`)
      .all(userId, like, like);
    const units = db
      .prepare(`SELECT id, code, title, description, semester_id FROM teaching_units WHERE user_id = ? AND (code LIKE ? ESCAPE '\\' OR title LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\') LIMIT 10`)
      .all(userId, like, like, like);
    const subjects = db
      .prepare(`
        SELECT s.id, s.name, s.code, s.teacher, s.color, sem.name AS semester_name
        FROM subjects s
        JOIN teaching_units tu ON tu.id = s.teaching_unit_id
        JOIN semesters sem ON sem.id = tu.semester_id
        WHERE s.user_id = ? AND (s.name LIKE ? ESCAPE '\\' OR s.code LIKE ? ESCAPE '\\' OR s.description LIKE ? ESCAPE '\\' OR s.teacher LIKE ? ESCAPE '\\')
        LIMIT 15
      `)
      .all(userId, like, like, like, like);
    const notes = db
      .prepare(`
        SELECT n.id, n.subject_id, n.title, n.category, n.updated_at, s.name AS subject_name
        FROM notes n JOIN subjects s ON s.id = n.subject_id
        WHERE n.user_id = ? AND (n.title LIKE ? ESCAPE '\\' OR n.plain_text LIKE ? ESCAPE '\\' OR n.category LIKE ? ESCAPE '\\')
        LIMIT 15
      `)
      .all(userId, like, like, like);
    const documents = db
      .prepare(`
        SELECT d.id, d.subject_id, d.display_name, d.extension, d.size_bytes, s.name AS subject_name
        FROM documents d JOIN subjects s ON s.id = d.subject_id
        WHERE d.user_id = ? AND (d.display_name LIKE ? ESCAPE '\\' OR d.description LIKE ? ESCAPE '\\' OR d.extension LIKE ? ESCAPE '\\')
        LIMIT 15
      `)
      .all(userId, like, like, like);
    const videos = db
      .prepare(`
        SELECT v.id, v.subject_id, v.title, v.category, v.platform, s.name AS subject_name
        FROM videos v JOIN subjects s ON s.id = v.subject_id
        WHERE v.user_id = ? AND (v.title LIKE ? ESCAPE '\\' OR v.description LIKE ? ESCAPE '\\' OR v.category LIKE ? ESCAPE '\\')
        LIMIT 15
      `)
      .all(userId, like, like, like);
    const links = db
      .prepare(`
        SELECT l.id, l.subject_id, l.title, l.url, l.domain, l.category, s.name AS subject_name
        FROM saved_links l JOIN subjects s ON s.id = l.subject_id
        WHERE l.user_id = ? AND (l.title LIKE ? ESCAPE '\\' OR l.url LIKE ? ESCAPE '\\' OR l.description LIKE ? ESCAPE '\\')
        LIMIT 15
      `)
      .all(userId, like, like, like);

    return { semesters, units, subjects, notes, documents, videos, links };
  },

  listNotifications(userId: number) {
    const items = db
      .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60`)
      .all(userId);
    const unread = db
      .prepare(`SELECT COUNT(*) AS count FROM notifications WHERE user_id = ? AND is_read = 0`)
      .get(userId) as { count: number };
    return { items, unreadCount: unread.count };
  },

  markNotificationRead(id: number, userId: number): void {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(id, userId);
  },

  markAllNotificationsRead(userId: number): void {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE user_id = ?`).run(userId);
  },

  savePushSubscription(userId: number, endpoint: string, keys: Record<string, string>, enabled: boolean): boolean {
    const existing = db
      .prepare(`SELECT user_id FROM push_subscriptions WHERE endpoint = ?`)
      .get(endpoint) as { user_id: number } | undefined;
    if (existing && existing.user_id !== userId) {
      return false;
    }

    db.prepare(`
      INSERT INTO push_subscriptions (user_id, endpoint, keys_json, enabled)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(endpoint) DO UPDATE
      SET enabled = excluded.enabled, keys_json = excluded.keys_json
      WHERE push_subscriptions.user_id = excluded.user_id
    `).run(userId, endpoint, JSON.stringify(keys), enabled ? 1 : 0);
    return true;
  },
};
