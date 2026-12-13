import { db } from './database.ts';
import { escapeLikePattern } from '../middlewares/authMiddleware.ts';

export const AdminModel = {
  getOverview() {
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
          (SELECT COALESCE(SUM(used_bytes), 0) FROM storage_quotas) AS total_storage_bytes,
          (SELECT COUNT(*) FROM payments WHERE status = 'pending') AS pending_payments,
          (SELECT COUNT(*) FROM payments WHERE status = 'approved') AS approved_payments,
          (SELECT COALESCE(SUM(amount_fcfa), 0) FROM payments WHERE status = 'approved') AS total_revenue_fcfa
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

    return { summary, byInstitution, byLevel, activityTrend, storageByExt };
  },

  listUsers(filters: { q?: string; institution?: string; level?: string; specialty?: string }) {
    const clauses: string[] = ['1=1'];
    const params: Array<string | number> = [];

    if (filters.q) {
      clauses.push(`(u.first_name LIKE ? ESCAPE '\\' OR u.last_name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\')`);
      const like = `%${escapeLikePattern(filters.q)}%`;
      params.push(like, like, like);
    }
    if (filters.institution) {
      clauses.push(`ap.institution_name LIKE ? ESCAPE '\\'`);
      params.push(`%${escapeLikePattern(filters.institution)}%`);
    }
    if (filters.level) {
      clauses.push(`ap.study_level LIKE ? ESCAPE '\\'`);
      params.push(`%${escapeLikePattern(filters.level)}%`);
    }
    if (filters.specialty) {
      clauses.push(`(ap.specialty LIKE ? ESCAPE '\\' OR ap.field_of_study LIKE ? ESCAPE '\\')`);
      const like = `%${escapeLikePattern(filters.specialty)}%`;
      params.push(like, like);
    }

    const users = db
      .prepare(`
        SELECT u.id, u.first_name, u.last_name, u.email, u.status, u.email_verified_at,
               u.payment_status, u.paid_at,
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
    return { users, roles };
  },

  findTargetUser(userId: number) {
    return db.prepare(`SELECT id, email, status FROM users WHERE id = ?`).get(userId) as
      | { id: number; email: string; status: string }
      | undefined;
  },

  updateUserStatus(targetId: number, status: 'active' | 'suspended'): void {
    db.prepare(`UPDATE users SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(status, targetId);
    if (status === 'suspended') {
      db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(targetId);
    }
  },

  updateUserRole(targetId: number, roleSlug: 'student' | 'admin'): boolean {
    const roleRow = db.prepare(`SELECT id FROM roles WHERE slug = ?`).get(roleSlug) as { id: number } | undefined;
    if (!roleRow) return false;
    db.prepare(`UPDATE users SET role_id = ?, updated_at = datetime('now') WHERE id = ?`).run(roleRow.id, targetId);
    if (roleSlug === 'admin') {
      db.prepare(`UPDATE users SET payment_status = 'exempt', updated_at = datetime('now') WHERE id = ?`).run(targetId);
    } else {
      // Demoting an admin revokes active privileged sessions and reconciles payment status
      db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(targetId);
      const hasApproved = db
        .prepare(`SELECT id FROM payments WHERE user_id = ? AND status = 'approved' LIMIT 1`)
        .get(targetId);
      const nextPaymentStatus = hasApproved ? 'paid' : 'unpaid';
      db.prepare(`UPDATE users SET payment_status = ?, updated_at = datetime('now') WHERE id = ?`).run(
        nextPaymentStatus,
        targetId
      );
    }
    return true;
  },

  updateUserPaymentStatus(targetId: number, paymentStatus: 'paid' | 'unpaid'): void {
    if (paymentStatus === 'paid') {
      db.prepare(
        `UPDATE users SET payment_status = 'paid', paid_at = COALESCE(paid_at, datetime('now')), updated_at = datetime('now') WHERE id = ?`
      ).run(targetId);
    } else {
      db.prepare(`UPDATE users SET payment_status = 'unpaid', paid_at = NULL, updated_at = datetime('now') WHERE id = ?`).run(
        targetId
      );
    }
  },

  updateUserQuota(targetId: number, quotaMb: number): void {
    const quotaBytes = quotaMb * 1024 * 1024;
    db.prepare(`
      INSERT INTO storage_quotas (user_id, quota_bytes, updated_at)
      VALUES (?, ?, datetime('now'))
      ON CONFLICT(user_id) DO UPDATE SET quota_bytes = excluded.quota_bytes, updated_at = datetime('now')
    `).run(targetId, quotaBytes);
  },

  deleteUserAndListFiles(targetId: number): string[] {
    const docs = db.prepare(`SELECT storage_filename FROM documents WHERE user_id = ?`).all(targetId) as Array<{
      storage_filename: string;
    }>;
    const vids = db
      .prepare(`SELECT storage_filename FROM videos WHERE user_id = ? AND source_type = 'upload' AND storage_filename != ''`)
      .all(targetId) as Array<{ storage_filename: string }>;
    db.prepare(`DELETE FROM users WHERE id = ?`).run(targetId);
    return [...docs.map((d) => d.storage_filename), ...vids.map((v) => v.storage_filename)];
  },

  getAcademicSupervision() {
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

    return { institutions, fields, anomalies };
  },

  getStorageSupervision() {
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

    return { files, topConsumers };
  },

  flagDocument(id: number, isFlagged: boolean, flagReason: string): void {
    db.prepare(`UPDATE documents SET is_flagged = ?, flag_reason = ? WHERE id = ?`).run(
      isFlagged ? 1 : 0,
      flagReason,
      id
    );
  },

  getSettings() {
    return db.prepare(`SELECT * FROM application_settings WHERE id = 1`).get() as Record<
      string,
      string | number | null
    >;
  },

  updateSettings(data: {
    app_name?: string;
    slogan?: string;
    primary_color?: string;
    accent_color?: string;
    max_file_size_mb?: number;
    allowed_extensions?: string;
    default_quota_mb?: number;
    maintenance_mode?: boolean;
    general_announcement?: string;
    terms_of_service?: string;
    subscription_amount_fcfa?: number;
    payment_phone_number?: string;
  }) {
    const cur = AdminModel.getSettings();
    db.prepare(`
      UPDATE application_settings
      SET app_name = ?, slogan = ?, primary_color = ?, accent_color = ?,
          max_file_size_mb = ?, allowed_extensions = ?, default_quota_mb = ?,
          maintenance_mode = ?, general_announcement = ?, terms_of_service = ?,
          subscription_amount_fcfa = ?, payment_phone_number = ?,
          updated_at = datetime('now')
      WHERE id = 1
    `).run(
      data.app_name ?? cur.app_name,
      data.slogan ?? cur.slogan,
      data.primary_color ?? cur.primary_color,
      data.accent_color ?? cur.accent_color,
      data.max_file_size_mb ?? cur.max_file_size_mb,
      data.allowed_extensions ?? cur.allowed_extensions,
      data.default_quota_mb ?? cur.default_quota_mb,
      data.maintenance_mode !== undefined ? (data.maintenance_mode ? 1 : 0) : cur.maintenance_mode,
      data.general_announcement ?? cur.general_announcement,
      data.terms_of_service ?? cur.terms_of_service,
      data.subscription_amount_fcfa ?? cur.subscription_amount_fcfa ?? 15000,
      data.payment_phone_number ?? cur.payment_phone_number ?? '+221 78 454 47 15'
    );
    return AdminModel.getSettings();
  },

  listActiveUserIds(): number[] {
    const rows = db.prepare(`SELECT id FROM users WHERE status = 'active'`).all() as Array<{ id: number }>;
    return rows.map((r) => r.id);
  },

  listActivityLogs(limit: number, action?: string) {
    return action
      ? db.prepare(`SELECT * FROM activity_logs WHERE action = ? ORDER BY created_at DESC LIMIT ?`).all(action, limit)
      : db.prepare(`SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT ?`).all(limit);
  },
};
