import { db } from './database.ts';
import { escapeLikePattern } from '../middlewares/authMiddleware.ts';

type DbRow = Record<string, string | number | null>;

export const AcademicModel = {
  getDashboardData(userId: number) {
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

    return {
      profile,
      counts,
      favoriteSubjects,
      recentSubjects,
      recentActivities,
      quota,
      announcement: announcement?.general_announcement || '',
    };
  },

  getAcademicTree(userId: number, includeArchived: boolean) {
    const years = db
      .prepare(
        `SELECT * FROM academic_years WHERE user_id = ? ${includeArchived ? '' : 'AND is_archived = 0'} ORDER BY is_current DESC, created_at DESC`
      )
      .all(userId);
    const semesters = db
      .prepare(
        `SELECT * FROM semesters WHERE user_id = ? ${includeArchived ? '' : 'AND is_archived = 0'} ORDER BY created_at ASC`
      )
      .all(userId);
    const teachingUnits = db
      .prepare(`SELECT * FROM teaching_units WHERE user_id = ? ORDER BY code ASC, created_at ASC`)
      .all(userId);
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
      .all(userId);

    return { years, semesters, teachingUnits, subjects };
  },

  createYear(
    userId: number,
    data: { label: string; start_date: string; end_date: string; is_current: boolean }
  ) {
    if (data.is_current) {
      db.prepare(`UPDATE academic_years SET is_current = 0 WHERE user_id = ?`).run(userId);
    }
    const result = db
      .prepare(`INSERT INTO academic_years (user_id, label, start_date, end_date, is_current) VALUES (?, ?, ?, ?, ?)`)
      .run(userId, data.label, data.start_date, data.end_date, data.is_current ? 1 : 0);
    const id = Number(result.lastInsertRowid);
    return { id, record: db.prepare(`SELECT * FROM academic_years WHERE id = ?`).get(id) };
  },

  findYear(id: number, userId: number): DbRow | undefined {
    return db.prepare(`SELECT * FROM academic_years WHERE id = ? AND user_id = ?`).get(id, userId) as DbRow | undefined;
  },

  updateYear(
    id: number,
    userId: number,
    existing: DbRow,
    data: { label?: string; start_date?: string; end_date?: string; is_current?: boolean; is_archived?: boolean }
  ) {
    if (data.is_current) {
      db.prepare(`UPDATE academic_years SET is_current = 0 WHERE user_id = ?`).run(userId);
    }
    db.prepare(`
      UPDATE academic_years
      SET label = ?, start_date = ?, end_date = ?, is_current = ?, is_archived = ?, updated_at = datetime('now')
      WHERE id = ? AND user_id = ?
    `).run(
      data.label ?? existing.label,
      data.start_date ?? existing.start_date,
      data.end_date ?? existing.end_date,
      data.is_current !== undefined ? (data.is_current ? 1 : 0) : existing.is_current,
      data.is_archived !== undefined ? (data.is_archived ? 1 : 0) : existing.is_archived,
      id,
      userId
    );
    return db.prepare(`SELECT * FROM academic_years WHERE id = ?`).get(id);
  },

  deleteYear(id: number, userId: number): boolean {
    const info = db.prepare(`DELETE FROM academic_years WHERE id = ? AND user_id = ?`).run(id, userId);
    return Number(info.changes) > 0;
  },

  createSemester(
    userId: number,
    data: { academic_year_id: number; name: string; description: string; period_start: string; period_end: string }
  ) {
    const result = db
      .prepare(`
        INSERT INTO semesters (user_id, academic_year_id, name, description, period_start, period_end)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(userId, data.academic_year_id, data.name, data.description, data.period_start, data.period_end);
    const id = Number(result.lastInsertRowid);
    return { id, record: db.prepare(`SELECT * FROM semesters WHERE id = ?`).get(id) };
  },

  findSemester(id: number, userId: number): DbRow | undefined {
    return db.prepare(`SELECT * FROM semesters WHERE id = ? AND user_id = ?`).get(id, userId) as DbRow | undefined;
  },

  updateSemester(
    id: number,
    userId: number,
    existing: DbRow,
    data: { name?: string; description?: string; period_start?: string; period_end?: string; is_archived?: boolean }
  ) {
    db.prepare(`
      UPDATE semesters
      SET name = ?, description = ?, period_start = ?, period_end = ?, is_archived = ?, updated_at = datetime('now')
      WHERE id = ? AND user_id = ?
    `).run(
      data.name ?? existing.name,
      data.description ?? existing.description,
      data.period_start ?? existing.period_start,
      data.period_end ?? existing.period_end,
      data.is_archived !== undefined ? (data.is_archived ? 1 : 0) : existing.is_archived,
      id,
      userId
    );
    return db.prepare(`SELECT * FROM semesters WHERE id = ?`).get(id);
  },

  deleteSemester(id: number, userId: number): boolean {
    const info = db.prepare(`DELETE FROM semesters WHERE id = ? AND user_id = ?`).run(id, userId);
    return Number(info.changes) > 0;
  },

  createTeachingUnit(
    userId: number,
    data: {
      semester_id: number;
      code: string;
      title: string;
      description: string;
      coefficient: number | null;
      credits: number | null;
    }
  ) {
    const result = db
      .prepare(`
        INSERT INTO teaching_units (user_id, semester_id, code, title, description, coefficient, credits)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(userId, data.semester_id, data.code, data.title, data.description, data.coefficient, data.credits);
    const id = Number(result.lastInsertRowid);
    return { id, record: db.prepare(`SELECT * FROM teaching_units WHERE id = ?`).get(id) };
  },

  findTeachingUnit(id: number, userId: number): DbRow | undefined {
    return db.prepare(`SELECT * FROM teaching_units WHERE id = ? AND user_id = ?`).get(id, userId) as DbRow | undefined;
  },

  updateTeachingUnit(
    id: number,
    userId: number,
    existing: DbRow,
    data: { code?: string; title?: string; description?: string; coefficient?: number | null; credits?: number | null }
  ) {
    db.prepare(`
      UPDATE teaching_units
      SET code = ?, title = ?, description = ?, coefficient = ?, credits = ?, updated_at = datetime('now')
      WHERE id = ? AND user_id = ?
    `).run(
      data.code ?? existing.code,
      data.title ?? existing.title,
      data.description ?? existing.description,
      data.coefficient !== undefined ? data.coefficient : existing.coefficient,
      data.credits !== undefined ? data.credits : existing.credits,
      id,
      userId
    );
    return db.prepare(`SELECT * FROM teaching_units WHERE id = ?`).get(id);
  },

  deleteTeachingUnit(id: number, userId: number): boolean {
    const info = db.prepare(`DELETE FROM teaching_units WHERE id = ? AND user_id = ?`).run(id, userId);
    return Number(info.changes) > 0;
  },

  createSubject(
    userId: number,
    data: {
      teaching_unit_id: number;
      name: string;
      code: string;
      description: string;
      teacher: string;
      coefficient: number | null;
      credits: number | null;
      color: string;
      icon: string;
      is_favorite: boolean;
    }
  ) {
    const result = db
      .prepare(`
        INSERT INTO subjects (user_id, teaching_unit_id, name, code, description, teacher, coefficient, credits, color, icon, is_favorite)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        userId,
        data.teaching_unit_id,
        data.name,
        data.code,
        data.description,
        data.teacher,
        data.coefficient,
        data.credits,
        data.color,
        data.icon,
        data.is_favorite ? 1 : 0
      );
    const id = Number(result.lastInsertRowid);
    return { id, record: db.prepare(`SELECT * FROM subjects WHERE id = ?`).get(id) };
  },

  getSubjectDetail(id: number, userId: number) {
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
      .get(id, userId) as Record<string, unknown> | undefined;

    if (!subject) return null;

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
        WHERE user_id = ? AND ((entity_type = 'subject' AND entity_id = ?) OR details LIKE ? ESCAPE '\\')
        ORDER BY created_at DESC
        LIMIT 8
      `)
      .all(userId, id, `%${escapeLikePattern(String(subject.name))}%`);

    return { subject, stats, recentActivity };
  },

  findSubject(id: number, userId: number): DbRow | undefined {
    return db.prepare(`SELECT * FROM subjects WHERE id = ? AND user_id = ?`).get(id, userId) as DbRow | undefined;
  },

  updateSubject(
    id: number,
    userId: number,
    existing: DbRow,
    data: {
      name?: string;
      code?: string;
      description?: string;
      teacher?: string;
      coefficient?: number | null;
      credits?: number | null;
      color?: string;
      icon?: string;
      is_favorite?: boolean;
      is_archived?: boolean;
    }
  ) {
    db.prepare(`
      UPDATE subjects
      SET name = ?, code = ?, description = ?, teacher = ?, coefficient = ?, credits = ?,
          color = ?, icon = ?, is_favorite = ?, is_archived = ?, updated_at = datetime('now')
      WHERE id = ? AND user_id = ?
    `).run(
      data.name ?? existing.name,
      data.code ?? existing.code,
      data.description ?? existing.description,
      data.teacher ?? existing.teacher,
      data.coefficient !== undefined ? data.coefficient : existing.coefficient,
      data.credits !== undefined ? data.credits : existing.credits,
      data.color ?? existing.color,
      data.icon ?? existing.icon,
      data.is_favorite !== undefined ? (data.is_favorite ? 1 : 0) : existing.is_favorite,
      data.is_archived !== undefined ? (data.is_archived ? 1 : 0) : existing.is_archived,
      id,
      userId
    );
    return db.prepare(`SELECT * FROM subjects WHERE id = ?`).get(id);
  },

  deleteSubject(id: number, userId: number): boolean {
    const info = db.prepare(`DELETE FROM subjects WHERE id = ? AND user_id = ?`).run(id, userId);
    return Number(info.changes) > 0;
  },
};
