import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { createNotification, db, logActivity, UPLOADS_DIR } from '../db.ts';
import { requireAdmin, requireAuth, type AuthedRequest } from '../auth.ts';

export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);

// Admin overview dashboard statistics (strictly aggregated — never exposes private note/document contents)
adminRouter.get('/overview', (_req: AuthedRequest, res) => {
  const summary = db
    .prepare(`
      SELECT
        (SELECT COUNT(*) FROM users) AS total_users,
        (SELECT COUNT(*) FROM users u JOIN roles r ON r.id = u.role_id WHERE r.slug = 'student') AS total_students,
        (SELECT COUNT(*) FROM users u JOIN roles r ON r.id = u.role_id WHERE r.slug = 'admin') AS total_admins,
        (SELECT COUNT(*) FROM users WHERE status = 'active') AS active_users,
        (SELECT COUNT(*) FROM institutions) AS total_institutions,
        (SELECT COUNT(*) FROM academic_years) AS total_years,
        (SELECT COUNT(*) FROM semesters) AS total_semesters,
        (SELECT COUNT(*) FROM teaching_units) AS total_units,
        (SELECT COUNT(*) FROM subjects) AS total_subjects,
        (SELECT COUNT(*) FROM notes) AS total_notes,
        (SELECT COUNT(*) FROM documents) AS total_documents,
        (SELECT COUNT(*) FROM videos) AS total_videos,
        (SELECT COUNT(*) FROM saved_links) AS total_links,
        (SELECT COALESCE(SUM(used_bytes), 0) FROM storage_quotas) AS total_storage_bytes
    `)
    .get();

  const byInstitution = db
    .prepare(`
      SELECT COALESCE(NULLIF(ap.institution_name, ''), 'Non renseigné') AS institution, COUNT(*) AS students
      FROM academic_profiles ap
      GROUP BY institution
      ORDER BY students DESC
      LIMIT 8
    `)
    .all();

  const byLevel = db
    .prepare(`
      SELECT COALESCE(NULLIF(ap.study_level, ''), 'Non renseigné') AS level, COUNT(*) AS count
      FROM academic_profiles ap
      GROUP BY level
      ORDER BY count DESC
      LIMIT 8
    `)
    .all();

  const activityTrend = db
    .prepare(`
      SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS events
      FROM activity_logs
      GROUP BY day
      ORDER BY day DESC
      LIMIT 14
    `)
    .all()
    .reverse();

  const storageByExt = db
    .prepare(`
      SELECT UPPER(extension) AS ext, COUNT(*) AS files, COALESCE(SUM(size_bytes), 0) AS bytes
      FROM documents
      GROUP BY UPPER(extension)
      ORDER BY bytes DESC
      LIMIT 8
    `)
    .all();

  res.json({ summary, byInstitution, byLevel, activityTrend, storageByExt });
});

// Users management
adminRouter.get('/users', (req: AuthedRequest, res) => {
  const q = String(req.query.q || '').trim();
  const institution = String(req.query.institution || '').trim();
  const level = String(req.query.level || '').trim();
  const specialty = String(req.query.specialty || '').trim();

  const clauses: string[] = ['1=1'];
  const params: Array<string | number> = [];

  if (q) {
    clauses.push(`(u.first_name LIKE ? OR u.last_name LIKE ? OR u.email LIKE ?)`);
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  if (institution) {
    clauses.push(`ap.institution_name LIKE ?`);
    params.push(`%${institution}%`);
  }
  if (level) {
    clauses.push(`ap.study_level LIKE ?`);
    params.push(`%${level}%`);
  }
  if (specialty) {
    clauses.push(`(ap.specialty LIKE ? OR ap.field_of_study LIKE ?)`);
    params.push(`%${specialty}%`, `%${specialty}%`);
  }

  const users = db
    .prepare(`
      SELECT u.id, u.first_name, u.last_name, u.email, u.status, u.email_verified_at,
             u.last_login_at, u.created_at, r.slug AS role_slug, r.name AS role_name,
             ap.institution_name, ap.country, ap.study_level, ap.field_of_study, ap.specialty, ap.current_academic_year,
             COALESCE(sq.used_bytes, 0) AS used_bytes, COALESCE(sq.quota_bytes, 524288000) AS quota_bytes,
             (SELECT COUNT(*) FROM semesters s WHERE s.user_id = u.id) AS semesters_count,
             (SELECT COUNT(*) FROM subjects sub WHERE sub.user_id = u.id) AS subjects_count,
             (SELECT COUNT(*) FROM documents d WHERE d.user_id = u.id) AS documents_count
      FROM users u
      JOIN roles r ON r.id = u.role_id
      LEFT JOIN academic_profiles ap ON ap.user_id = u.id
      LEFT JOIN storage_quotas sq ON sq.user_id = u.id
      WHERE ${clauses.join(' AND ')}
      ORDER BY u.created_at DESC
    `)
    .all(...params);

  const roles = db.prepare(`SELECT id, slug, name, description FROM roles`).all();
  res.json({ users, roles });
});

adminRouter.patch('/users/:id', (req: AuthedRequest, res) => {
  const targetId = Number(req.params.id);
  const parsed = z
    .object({
      status: z.enum(['active', 'suspended']).optional(),
      role_slug: z.enum(['student', 'admin']).optional(),
      quota_mb: z.coerce.number().int().min(10).max(50000).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Paramètres invalides.' });

  const target = db.prepare(`SELECT id, email, status FROM users WHERE id = ?`).get(targetId) as
    | { id: number; email: string; status: string }
    | undefined;
  if (!target) return res.status(404).json({ error: 'Utilisateur introuvable.' });

  if (targetId === req.user!.id && parsed.data.status === 'suspended') {
    return res.status(400).json({ error: 'Vous ne pouvez pas suspendre votre propre compte administrateur.' });
  }

  if (parsed.data.status) {
    db.prepare(`UPDATE users SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(
      parsed.data.status,
      targetId
    );
    if (parsed.data.status === 'suspended') {
      db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(targetId);
    }
    logActivity({
      userId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: 'admin',
      action: parsed.data.status === 'suspended' ? 'suspend' : 'reactivate',
      entityType: 'user',
      entityId: targetId,
      details: `Compte ${target.email} passé à ${parsed.data.status}`,
    });
  }

  if (parsed.data.role_slug) {
    if (targetId === req.user!.id && parsed.data.role_slug !== 'admin') {
      return res.status(400).json({ error: 'Impossible de retirer votre propre rôle administrateur.' });
    }
    const roleRow = db.prepare(`SELECT id FROM roles WHERE slug = ?`).get(parsed.data.role_slug) as
      | { id: number }
      | undefined;
    if (roleRow) {
      db.prepare(`UPDATE users SET role_id = ?, updated_at = datetime('now') WHERE id = ?`).run(roleRow.id, targetId);
      logActivity({
        userId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: 'admin',
        action: 'role_change',
        entityType: 'user',
        entityId: targetId,
        details: `Rôle de ${target.email} modifié vers ${parsed.data.role_slug}`,
      });
    }
  }

  if (parsed.data.quota_mb !== undefined) {
    const quotaBytes = parsed.data.quota_mb * 1024 * 1024;
    db.prepare(`
      INSERT INTO storage_quotas (user_id, quota_bytes, updated_at)
      VALUES (?, ?, datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET quota_bytes = excluded.quota_bytes, updated_at = datetime('now')
    `).run(targetId, quotaBytes);
    logActivity({
      userId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: 'admin',
      action: 'quota_update',
      entityType: 'storage_quota',
      entityId: targetId,
      details: `Quota de ${target.email} défini à ${parsed.data.quota_mb} Mo`,
    });
  }

  res.json({ updated: true });
});

adminRouter.delete('/users/:id', (req: AuthedRequest, res) => {
  const targetId = Number(req.params.id);
  if (targetId === req.user!.id) {
    return res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte depuis la console.' });
  }
  const target = db.prepare(`SELECT email FROM users WHERE id = ?`).get(targetId) as { email: string } | undefined;
  if (!target) return res.status(404).json({ error: 'Utilisateur introuvable.' });

  const docs = db.prepare(`SELECT storage_filename FROM documents WHERE user_id = ?`).all(targetId) as Array<{
    storage_filename: string;
  }>;
  db.prepare(`DELETE FROM users WHERE id = ?`).run(targetId);

  for (const d of docs) {
    const resolved = path.resolve(UPLOADS_DIR, path.basename(d.storage_filename));
    if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
      try {
        fs.unlinkSync(resolved);
      } catch {
        // ignore
      }
    }
  }

  logActivity({
    userId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: 'admin',
    action: 'delete',
    entityType: 'user',
    entityId: targetId,
    details: `Suppression du compte ${target.email}`,
  });

  res.json({ deleted: true });
});

// Academic supervision (metadata & anomalies only — strict privacy preserved)
adminRouter.get('/academics', (_req: AuthedRequest, res) => {
  const institutions = db
    .prepare(`
      SELECT i.id, i.name, i.country, i.city,
        (SELECT COUNT(*) FROM academic_profiles ap WHERE ap.institution_name = i.name) AS student_count
      FROM institutions i
      ORDER BY student_count DESC, i.name ASC
    `)
    .all();

  const fields = db
    .prepare(`
      SELECT COALESCE(NULLIF(field_of_study, ''), 'Non renseignée') AS field,
             COUNT(*) AS students
      FROM academic_profiles
      GROUP BY field
      ORDER BY students DESC
      LIMIT 12
    `)
    .all();

  const anomalies = db
    .prepare(`
      SELECT 'empty_semester' AS type, s.id AS entity_id, s.name AS label, u.email AS owner_email, s.created_at
      FROM semesters s
      JOIN users u ON u.id = s.user_id
      LEFT JOIN teaching_units tu ON tu.semester_id = s.id
      WHERE tu.id IS NULL
      LIMIT 15
    `)
    .all();

  res.json({ institutions, fields, anomalies });
});

// Storage & files supervision (metadata only — never returns file bytes or private note content)
adminRouter.get('/storage', (_req: AuthedRequest, res) => {
  const files = db
    .prepare(`
      SELECT d.id, d.display_name, d.extension, d.mime_type, d.size_bytes, d.is_flagged, d.flag_reason, d.created_at,
             u.email AS owner_email, u.first_name, u.last_name
      FROM documents d
      JOIN users u ON u.id = d.user_id
      ORDER BY d.is_flagged DESC, d.size_bytes DESC
      LIMIT 100
    `)
    .all();

  const topConsumers = db
    .prepare(`
      SELECT u.id, u.first_name, u.last_name, u.email,
             COALESCE(sq.used_bytes, 0) AS used_bytes,
             COALESCE(sq.quota_bytes, 524288000) AS quota_bytes
      FROM users u
      LEFT JOIN storage_quotas sq ON sq.user_id = u.id
      ORDER BY used_bytes DESC
      LIMIT 15
    `)
    .all();

  res.json({ files, topConsumers });
});

adminRouter.patch('/storage/documents/:id/flag', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const parsed = z.object({ is_flagged: z.boolean(), flag_reason: z.string().max(240).optional().default('') }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });

  db.prepare(`UPDATE documents SET is_flagged = ?, flag_reason = ? WHERE id = ?`).run(
    parsed.data.is_flagged ? 1 : 0,
    parsed.data.flag_reason,
    id
  );
  logActivity({
    userId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: 'admin',
    action: parsed.data.is_flagged ? 'flag_file' : 'unflag_file',
    entityType: 'document',
    entityId: id,
    details: parsed.data.flag_reason || 'Mise à jour du signalement',
  });
  res.json({ updated: true });
});

// Platform settings & broadcast notification
adminRouter.get('/settings', (_req: AuthedRequest, res) => {
  const settings = db.prepare(`SELECT * FROM application_settings WHERE id = 1`).get();
  res.json(settings);
});

adminRouter.patch('/settings', (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      app_name: z.string().trim().min(2).max(60).optional(),
      slogan: z.string().trim().min(2).max(160).optional(),
      primary_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      accent_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      max_file_size_mb: z.coerce.number().int().min(1).max(200).optional(),
      allowed_extensions: z.string().max(400).optional(),
      default_quota_mb: z.coerce.number().int().min(20).max(50000).optional(),
      maintenance_mode: z.boolean().optional(),
      general_announcement: z.string().max(500).optional(),
      terms_of_service: z.string().max(5000).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Paramètres invalides.' });

  const cur = db.prepare(`SELECT * FROM application_settings WHERE id = 1`).get() as Record<
    string,
    string | number | null
  >;
  db.prepare(`
    UPDATE application_settings
    SET app_name = ?, slogan = ?, primary_color = ?, accent_color = ?,
        max_file_size_mb = ?, allowed_extensions = ?, default_quota_mb = ?,
        maintenance_mode = ?, general_announcement = ?, terms_of_service = ?,
        updated_at = datetime('now')
    WHERE id = 1
  `).run(
    parsed.data.app_name ?? cur.app_name,
    parsed.data.slogan ?? cur.slogan,
    parsed.data.primary_color ?? cur.primary_color,
    parsed.data.accent_color ?? cur.accent_color,
    parsed.data.max_file_size_mb ?? cur.max_file_size_mb,
    parsed.data.allowed_extensions ?? cur.allowed_extensions,
    parsed.data.default_quota_mb ?? cur.default_quota_mb,
    parsed.data.maintenance_mode !== undefined ? (parsed.data.maintenance_mode ? 1 : 0) : cur.maintenance_mode,
    parsed.data.general_announcement ?? cur.general_announcement,
    parsed.data.terms_of_service ?? cur.terms_of_service
  );

  logActivity({
    userId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: 'admin',
    action: 'update',
    entityType: 'application_settings',
    entityId: 1,
    details: 'Mise à jour des paramètres globaux de SORA',
  });

  res.json(db.prepare(`SELECT * FROM application_settings WHERE id = 1`).get());
});

adminRouter.post('/broadcast', (req: AuthedRequest, res) => {
  const parsed = z.object({ title: z.string().trim().min(2).max(120), message: z.string().trim().min(2).max(600) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Titre et message requis.' });

  const users = db.prepare(`SELECT id FROM users WHERE status = 'active'`).all() as Array<{ id: number }>;
  for (const u of users) {
    createNotification({
      userId: u.id,
      type: 'admin',
      title: parsed.data.title,
      message: parsed.data.message,
      linkUrl: '/app/notifications',
    });
  }

  logActivity({
    userId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: 'admin',
    action: 'broadcast',
    entityType: 'notification',
    details: `Diffusion générale : ${parsed.data.title} (${users.length} destinataires)`,
  });

  res.json({ sent: users.length });
});

// Activity logs
adminRouter.get('/logs', (req: AuthedRequest, res) => {
  const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));
  const action = String(req.query.action || '').trim();
  const rows = action
    ? db
        .prepare(`SELECT * FROM activity_logs WHERE action = ? ORDER BY created_at DESC LIMIT ?`)
        .all(action, limit)
    : db.prepare(`SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT ?`).all(limit);
  res.json(rows);
});
