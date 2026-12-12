import { Router } from 'express';
import { z } from 'zod';
import { createNotification, db, logActivity } from '../db.ts';
import { requireAuth, type AuthedRequest } from '../auth.ts';

export const academicsRouter = Router();
academicsRouter.use(requireAuth);

// Student Dashboard overview
academicsRouter.get('/dashboard', (req: AuthedRequest, res) => {
  const userId = req.user!.id;

  const profile = db.prepare(`SELECT * FROM academic_profiles WHERE user_id = ?`).get(userId) || null;
  const counts = db
    .prepare(`
      SELECT
        (SELECT COUNT(*) FROM academic_years WHERE user_id = ? AND is_archived = 0) AS years,
        (SELECT COUNT(*) FROM semesters WHERE user_id = ? AND is_archived = 0) AS semesters,
        (SELECT COUNT(*) FROM teaching_units WHERE user_id = ?) AS teaching_units,
        (SELECT COUNT(*) FROM subjects WHERE user_id = ? AND is_archived = 0) AS subjects,
        (SELECT COUNT(*) FROM notes WHERE user_id = ? AND is_archived = 0) AS notes,
        (SELECT COUNT(*) FROM documents WHERE user_id = ?) AS documents,
        (SELECT COUNT(*) FROM videos WHERE user_id = ?) AS videos,
        (SELECT COUNT(*) FROM saved_links WHERE user_id = ?) AS links
    `)
    .get(userId, userId, userId, userId, userId, userId, userId, userId);

  const favoriteSubjects = db
    .prepare(`
      SELECT s.*, tu.code AS tu_code, tu.title AS tu_title, sem.name AS semester_name,
        (SELECT COUNT(*) FROM notes n WHERE n.subject_id = s.id AND n.is_archived = 0) AS notes_count,
        (SELECT COUNT(*) FROM documents d WHERE d.subject_id = s.id) AS docs_count
      FROM subjects s
      JOIN teaching_units tu ON tu.id = s.teaching_unit_id
      JOIN semesters sem ON sem.id = tu.semester_id
      WHERE s.user_id = ? AND s.is_archived = 0 AND s.is_favorite = 1
      ORDER BY s.updated_at DESC
      LIMIT 6
    `)
    .all(userId);

  const recentSubjects = db
    .prepare(`
      SELECT s.*, tu.code AS tu_code, tu.title AS tu_title, sem.name AS semester_name,
        (SELECT COUNT(*) FROM notes n WHERE n.subject_id = s.id AND n.is_archived = 0) AS notes_count,
        (SELECT COUNT(*) FROM documents d WHERE d.subject_id = s.id) AS docs_count
      FROM subjects s
      JOIN teaching_units tu ON tu.id = s.teaching_unit_id
      JOIN semesters sem ON sem.id = tu.semester_id
      WHERE s.user_id = ? AND s.is_archived = 0
      ORDER BY s.updated_at DESC
      LIMIT 6
    `)
    .all(userId);

  const recentActivities = db
    .prepare(`
      SELECT id, action, entity_type, entity_id, details, created_at
      FROM activity_logs
      WHERE user_id = ?
      ORDER BY created_at DESC
      LIMIT 12
    `)
    .all(userId);

  const quota = db.prepare(`SELECT quota_bytes, used_bytes FROM storage_quotas WHERE user_id = ?`).get(userId) || {
    quota_bytes: 524288000,
    used_bytes: 0,
  };

  const announcement = db.prepare(`SELECT general_announcement FROM application_settings WHERE id = 1`).get() as
    | { general_announcement: string }
    | undefined;

  res.json({
    profile,
    counts,
    favoriteSubjects,
    recentSubjects,
    recentActivities,
    quota,
    announcement: announcement?.general_announcement || '',
  });
});

// Full academic hierarchy tree
academicsRouter.get('/academics/tree', (req: AuthedRequest, res) => {
  const userId = req.user!.id;
  const includeArchived = req.query.archived === 'true';

  const years = db
    .prepare(
      `SELECT * FROM academic_years WHERE user_id = ? ${includeArchived ? '' : 'AND is_archived = 0'} ORDER BY is_current DESC, created_at DESC`
    )
    .all(userId) as Array<Record<string, unknown>>;

  const semesters = db
    .prepare(
      `SELECT * FROM semesters WHERE user_id = ? ${includeArchived ? '' : 'AND is_archived = 0'} ORDER BY created_at ASC`
    )
    .all(userId) as Array<Record<string, unknown>>;

  const units = db
    .prepare(`SELECT * FROM teaching_units WHERE user_id = ? ORDER BY code ASC, created_at ASC`)
    .all(userId) as Array<Record<string, unknown>>;

  const subjects = db
    .prepare(`
      SELECT s.*,
        (SELECT COUNT(*) FROM notes n WHERE n.subject_id = s.id AND n.is_archived = 0) AS notes_count,
        (SELECT COUNT(*) FROM documents d WHERE d.subject_id = s.id) AS documents_count,
        (SELECT COUNT(*) FROM videos v WHERE v.subject_id = s.id) AS videos_count,
        (SELECT COUNT(*) FROM saved_links l WHERE l.subject_id = s.id) AS links_count
      FROM subjects s
      WHERE s.user_id = ? ${includeArchived ? '' : 'AND s.is_archived = 0'}
      ORDER BY s.is_favorite DESC, s.name ASC
    `)
    .all(userId) as Array<Record<string, unknown>>;

  res.json({ years, semesters, teachingUnits: units, subjects });
});

// Academic Years CRUD
const yearSchema = z.object({
  label: z.string().trim().min(2).max(80),
  start_date: z.string().max(32).optional().default(''),
  end_date: z.string().max(32).optional().default(''),
  is_current: z.boolean().optional().default(false),
  is_archived: z.boolean().optional().default(false),
});

academicsRouter.post('/academics/years', (req: AuthedRequest, res) => {
  const parsed = yearSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Données invalides pour l’année académique.' });
  const userId = req.user!.id;
  const { label, start_date, end_date, is_current } = parsed.data;

  if (is_current) {
    db.prepare(`UPDATE academic_years SET is_current = 0 WHERE user_id = ?`).run(userId);
  }

  const result = db
    .prepare(
      `INSERT INTO academic_years (user_id, label, start_date, end_date, is_current) VALUES (?, ?, ?, ?, ?)`
    )
    .run(userId, label, start_date, end_date, is_current ? 1 : 0);

  const id = Number(result.lastInsertRowid);
  logActivity({
    userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'create',
    entityType: 'academic_year',
    entityId: id,
    details: `Création de l'année académique ${label}`,
  });

  res.status(201).json(db.prepare(`SELECT * FROM academic_years WHERE id = ?`).get(id));
});

academicsRouter.patch('/academics/years/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const existing = db.prepare(`SELECT * FROM academic_years WHERE id = ? AND user_id = ?`).get(id, userId) as
    | Record<string, string | number | null>
    | undefined;
  if (!existing) return res.status(404).json({ error: 'Année académique introuvable.' });

  const parsed = yearSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });

  if (parsed.data.is_current) {
    db.prepare(`UPDATE academic_years SET is_current = 0 WHERE user_id = ?`).run(userId);
  }

  db.prepare(`
    UPDATE academic_years
    SET label = ?, start_date = ?, end_date = ?, is_current = ?, is_archived = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(
    parsed.data.label ?? existing.label,
    parsed.data.start_date ?? existing.start_date,
    parsed.data.end_date ?? existing.end_date,
    parsed.data.is_current !== undefined ? (parsed.data.is_current ? 1 : 0) : existing.is_current,
    parsed.data.is_archived !== undefined ? (parsed.data.is_archived ? 1 : 0) : existing.is_archived,
    id,
    userId
  );

  logActivity({
    userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'update',
    entityType: 'academic_year',
    entityId: id,
    details: `Mise à jour de l'année ${parsed.data.label ?? existing.label}`,
  });

  res.json(db.prepare(`SELECT * FROM academic_years WHERE id = ?`).get(id));
});

academicsRouter.delete('/academics/years/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const info = db.prepare(`DELETE FROM academic_years WHERE id = ? AND user_id = ?`).run(id, userId);
  if (!info.changes) return res.status(404).json({ error: 'Année académique introuvable.' });
  logActivity({
    userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'delete',
    entityType: 'academic_year',
    entityId: id,
    details: 'Suppression d’une année académique',
  });
  res.json({ deleted: true });
});

// Semesters CRUD
const semesterSchema = z.object({
  academic_year_id: z.coerce.number().int().positive(),
  name: z.string().trim().min(2).max(100),
  description: z.string().max(400).optional().default(''),
  period_start: z.string().max(32).optional().default(''),
  period_end: z.string().max(32).optional().default(''),
  is_archived: z.boolean().optional().default(false),
});

academicsRouter.post('/academics/semesters', (req: AuthedRequest, res) => {
  const parsed = semesterSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Données invalides pour le semestre.' });
  const userId = req.user!.id;
  const year = db
    .prepare(`SELECT id FROM academic_years WHERE id = ? AND user_id = ?`)
    .get(parsed.data.academic_year_id, userId);
  if (!year) return res.status(404).json({ error: 'Année académique introuvable.' });

  const result = db
    .prepare(`
      INSERT INTO semesters (user_id, academic_year_id, name, description, period_start, period_end)
      VALUES (?, ?, ?, ?, ?, ?)
    `)
    .run(
      userId,
      parsed.data.academic_year_id,
      parsed.data.name,
      parsed.data.description,
      parsed.data.period_start,
      parsed.data.period_end
    );
  const id = Number(result.lastInsertRowid);

  logActivity({
    userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'create',
    entityType: 'semester',
    entityId: id,
    details: `Création du semestre ${parsed.data.name}`,
  });
  createNotification({
    userId,
    type: 'semester',
    title: 'Nouveau semestre créé',
    message: `Le semestre « ${parsed.data.name} » a été ajouté à votre parcours.`,
    linkUrl: '/app/academics',
  });

  res.status(201).json(db.prepare(`SELECT * FROM semesters WHERE id = ?`).get(id));
});

academicsRouter.patch('/academics/semesters/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const existing = db.prepare(`SELECT * FROM semesters WHERE id = ? AND user_id = ?`).get(id, userId) as
    | Record<string, string | number | null>
    | undefined;
  if (!existing) return res.status(404).json({ error: 'Semestre introuvable.' });

  const parsed = semesterSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });

  db.prepare(`
    UPDATE semesters
    SET name = ?, description = ?, period_start = ?, period_end = ?, is_archived = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(
    parsed.data.name ?? existing.name,
    parsed.data.description ?? existing.description,
    parsed.data.period_start ?? existing.period_start,
    parsed.data.period_end ?? existing.period_end,
    parsed.data.is_archived !== undefined ? (parsed.data.is_archived ? 1 : 0) : existing.is_archived,
    id,
    userId
  );

  res.json(db.prepare(`SELECT * FROM semesters WHERE id = ?`).get(id));
});

academicsRouter.delete('/academics/semesters/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const info = db.prepare(`DELETE FROM semesters WHERE id = ? AND user_id = ?`).run(id, userId);
  if (!info.changes) return res.status(404).json({ error: 'Semestre introuvable.' });
  logActivity({
    userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'delete',
    entityType: 'semester',
    entityId: id,
    details: 'Suppression d’un semestre',
  });
  res.json({ deleted: true });
});

// Teaching Units (UE) CRUD
const tuSchema = z.object({
  semester_id: z.coerce.number().int().positive(),
  code: z.string().trim().min(1).max(40),
  title: z.string().trim().min(2).max(140),
  description: z.string().max(400).optional().default(''),
  coefficient: z.union([z.coerce.number().min(0).max(100), z.null(), z.literal('')]).optional(),
  credits: z.union([z.coerce.number().min(0).max(120), z.null(), z.literal('')]).optional(),
});

academicsRouter.post('/academics/units', (req: AuthedRequest, res) => {
  const parsed = tuSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Données invalides pour l’UE.' });
  const userId = req.user!.id;
  const sem = db
    .prepare(`SELECT id FROM semesters WHERE id = ? AND user_id = ?`)
    .get(parsed.data.semester_id, userId);
  if (!sem) return res.status(404).json({ error: 'Semestre introuvable.' });

  const coeff = parsed.data.coefficient === '' || parsed.data.coefficient === undefined ? null : parsed.data.coefficient;
  const cred = parsed.data.credits === '' || parsed.data.credits === undefined ? null : parsed.data.credits;

  const result = db
    .prepare(`
      INSERT INTO teaching_units (user_id, semester_id, code, title, description, coefficient, credits)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `)
    .run(userId, parsed.data.semester_id, parsed.data.code, parsed.data.title, parsed.data.description, coeff, cred);
  const id = Number(result.lastInsertRowid);

  logActivity({
    userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'create',
    entityType: 'teaching_unit',
    entityId: id,
    details: `Ajout de l'UE ${parsed.data.code} — ${parsed.data.title}`,
  });

  res.status(201).json(db.prepare(`SELECT * FROM teaching_units WHERE id = ?`).get(id));
});

academicsRouter.patch('/academics/units/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const existing = db.prepare(`SELECT * FROM teaching_units WHERE id = ? AND user_id = ?`).get(id, userId) as
    | Record<string, string | number | null>
    | undefined;
  if (!existing) return res.status(404).json({ error: 'UE introuvable.' });

  const parsed = tuSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });

  const coeff =
    parsed.data.coefficient === undefined
      ? existing.coefficient
      : parsed.data.coefficient === ''
        ? null
        : parsed.data.coefficient;
  const cred =
    parsed.data.credits === undefined ? existing.credits : parsed.data.credits === '' ? null : parsed.data.credits;

  db.prepare(`
    UPDATE teaching_units
    SET code = ?, title = ?, description = ?, coefficient = ?, credits = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(
    parsed.data.code ?? existing.code,
    parsed.data.title ?? existing.title,
    parsed.data.description ?? existing.description,
    coeff as number | null,
    cred as number | null,
    id,
    userId
  );

  res.json(db.prepare(`SELECT * FROM teaching_units WHERE id = ?`).get(id));
});

academicsRouter.delete('/academics/units/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const info = db.prepare(`DELETE FROM teaching_units WHERE id = ? AND user_id = ?`).run(id, userId);
  if (!info.changes) return res.status(404).json({ error: 'UE introuvable.' });
  res.json({ deleted: true });
});

// Subjects CRUD
const subjectSchema = z.object({
  teaching_unit_id: z.coerce.number().int().positive(),
  name: z.string().trim().min(2).max(140),
  code: z.string().max(40).optional().default(''),
  description: z.string().max(600).optional().default(''),
  teacher: z.string().max(120).optional().default(''),
  coefficient: z.union([z.coerce.number().min(0).max(100), z.null(), z.literal('')]).optional(),
  credits: z.union([z.coerce.number().min(0).max(120), z.null(), z.literal('')]).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#2563EB'),
  icon: z.string().max(40).optional().default('BookOpen'),
  is_favorite: z.boolean().optional(),
  is_archived: z.boolean().optional(),
});

academicsRouter.post('/academics/subjects', (req: AuthedRequest, res) => {
  const parsed = subjectSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Données invalides pour la matière.' });
  const userId = req.user!.id;
  const tu = db
    .prepare(`SELECT id FROM teaching_units WHERE id = ? AND user_id = ?`)
    .get(parsed.data.teaching_unit_id, userId);
  if (!tu) return res.status(404).json({ error: 'Unité d’enseignement introuvable.' });

  const coeff = parsed.data.coefficient === '' || parsed.data.coefficient === undefined ? null : parsed.data.coefficient;
  const cred = parsed.data.credits === '' || parsed.data.credits === undefined ? null : parsed.data.credits;

  const result = db
    .prepare(`
      INSERT INTO subjects (user_id, teaching_unit_id, name, code, description, teacher, coefficient, credits, color, icon, is_favorite)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      userId,
      parsed.data.teaching_unit_id,
      parsed.data.name,
      parsed.data.code,
      parsed.data.description,
      parsed.data.teacher,
      coeff,
      cred,
      parsed.data.color,
      parsed.data.icon,
      parsed.data.is_favorite ? 1 : 0
    );
  const id = Number(result.lastInsertRowid);

  logActivity({
    userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'create',
    entityType: 'subject',
    entityId: id,
    details: `Ajout de la matière ${parsed.data.name}`,
  });
  createNotification({
    userId,
    type: 'subject',
    title: 'Nouvelle matière ajoutée',
    message: `L'espace de travail « ${parsed.data.name} » est prêt.`,
    linkUrl: `/app/subjects/${id}`,
  });

  res.status(201).json(db.prepare(`SELECT * FROM subjects WHERE id = ?`).get(id));
});

academicsRouter.get('/subjects/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const subject = db
    .prepare(`
      SELECT s.*,
        tu.code AS tu_code, tu.title AS tu_title, tu.id AS tu_id,
        sem.name AS semester_name, sem.id AS semester_id,
        ay.label AS academic_year_label, ay.id AS academic_year_id
      FROM subjects s
      JOIN teaching_units tu ON tu.id = s.teaching_unit_id
      JOIN semesters sem ON sem.id = tu.semester_id
      JOIN academic_years ay ON ay.id = sem.academic_year_id
      WHERE s.id = ? AND s.user_id = ?
    `)
    .get(id, userId);

  if (!subject) return res.status(404).json({ error: 'Matière introuvable.' });

  const stats = db
    .prepare(`
      SELECT
        (SELECT COUNT(*) FROM notes WHERE subject_id = ? AND user_id = ? AND is_archived = 0) AS notes,
        (SELECT COUNT(*) FROM documents WHERE subject_id = ? AND user_id = ?) AS documents,
        (SELECT COUNT(*) FROM videos WHERE subject_id = ? AND user_id = ?) AS videos,
        (SELECT COUNT(*) FROM saved_links WHERE subject_id = ? AND user_id = ?) AS links,
        (SELECT COALESCE(SUM(size_bytes), 0) FROM documents WHERE subject_id = ? AND user_id = ?) AS storage_bytes
    `)
    .get(id, userId, id, userId, id, userId, id, userId, id, userId);

  const recentActivity = db
    .prepare(`
      SELECT id, action, entity_type, details, created_at
      FROM activity_logs
      WHERE user_id = ? AND ((entity_type = 'subject' AND entity_id = ?) OR details LIKE ?)
      ORDER BY created_at DESC
      LIMIT 8
    `)
    .all(userId, id, `%${String((subject as Record<string, unknown>).name)}%`);

  res.json({ subject, stats, recentActivity });
});

academicsRouter.patch('/subjects/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const existing = db.prepare(`SELECT * FROM subjects WHERE id = ? AND user_id = ?`).get(id, userId) as
    | Record<string, string | number | null>
    | undefined;
  if (!existing) return res.status(404).json({ error: 'Matière introuvable.' });

  const parsed = subjectSchema.partial().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });

  const coeff =
    parsed.data.coefficient === undefined
      ? existing.coefficient
      : parsed.data.coefficient === ''
        ? null
        : parsed.data.coefficient;
  const cred =
    parsed.data.credits === undefined ? existing.credits : parsed.data.credits === '' ? null : parsed.data.credits;

  db.prepare(`
    UPDATE subjects
    SET name = ?, code = ?, description = ?, teacher = ?, coefficient = ?, credits = ?,
        color = ?, icon = ?, is_favorite = ?, is_archived = ?, updated_at = datetime('now')
    WHERE id = ? AND user_id = ?
  `).run(
    parsed.data.name ?? existing.name,
    parsed.data.code ?? existing.code,
    parsed.data.description ?? existing.description,
    parsed.data.teacher ?? existing.teacher,
    coeff as number | null,
    cred as number | null,
    parsed.data.color ?? existing.color,
    parsed.data.icon ?? existing.icon,
    parsed.data.is_favorite !== undefined ? (parsed.data.is_favorite ? 1 : 0) : existing.is_favorite,
    parsed.data.is_archived !== undefined ? (parsed.data.is_archived ? 1 : 0) : existing.is_archived,
    id,
    userId
  );

  res.json(db.prepare(`SELECT * FROM subjects WHERE id = ?`).get(id));
});

academicsRouter.delete('/subjects/:id', (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const userId = req.user!.id;
  const info = db.prepare(`DELETE FROM subjects WHERE id = ? AND user_id = ?`).run(id, userId);
  if (!info.changes) return res.status(404).json({ error: 'Matière introuvable.' });
  logActivity({
    userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'delete',
    entityType: 'subject',
    entityId: id,
    details: 'Suppression d’une matière',
  });
  res.json({ deleted: true });
});
