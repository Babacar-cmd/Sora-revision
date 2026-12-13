import crypto from 'node:crypto';
import { db, seedStarterAcademicSpace } from './database.ts';

const DUMMY_SCRYPT_SALT = '00000000000000000000000000000000';
const MAX_ACTIVE_SESSIONS_PER_USER = 10;

export interface AuthUser {
  id: number;
  roleId: number;
  roleSlug: 'student' | 'admin';
  roleName: string;
  firstName: string;
  lastName: string;
  email: string;
  emailVerifiedAt: string | null;
  status: 'active' | 'suspended';
  paymentStatus: 'unpaid' | 'pending' | 'paid' | 'rejected' | 'exempt';
  paidAt: string | null;
  hasPaidAccess: boolean;
  themeMode: 'light' | 'dark' | 'system';
  themeAccent: string;
  notificationPrefs: Record<string, boolean>;
  permissions: string[];
}

export const AuthModel = {
  hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
    const salt = existingSalt || crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return { hash: derived, salt };
  },

  verifyPassword(password: string, storedHash: string, salt: string): boolean {
    if (!storedHash || !salt || storedHash.length !== 128) return false;
    const candidate = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(storedHash, 'hex');
    if (candidate.length !== expected.length) return false;
    return crypto.timingSafeEqual(candidate, expected);
  },

  /** Runs a constant-work dummy derivation to prevent timing-based account enumeration. */
  performDummyPasswordWork(password: string): void {
    crypto.scryptSync(password || 'dummy', DUMMY_SCRYPT_SALT, 64);
  },

  hashToken(rawToken: string): string {
    return crypto.createHash('sha256').update(rawToken).digest('hex');
  },

  generateRawToken(): string {
    return crypto.randomBytes(32).toString('hex');
  },

  getPublicConfig() {
    const settings = db
      .prepare(
        `SELECT app_name, slogan, logo_url, primary_color, accent_color, max_file_size_mb, allowed_extensions, maintenance_mode, general_announcement, terms_of_service, subscription_amount_fcfa FROM application_settings WHERE id = 1`
      )
      .get();
    const institutions = db.prepare(`SELECT id, name, country, city FROM institutions ORDER BY name ASC`).all();
    const adminCountRow = db
      .prepare(`SELECT COUNT(*) AS count FROM users u JOIN roles r ON r.id = u.role_id WHERE r.slug = 'admin'`)
      .get() as { count: number };

    return { settings, institutions, adminCount: adminCountRow.count };
  },

  countAdmins(): number {
    const row = db
      .prepare(`SELECT COUNT(*) AS count FROM users u JOIN roles r ON r.id = u.role_id WHERE r.slug = 'admin'`)
      .get() as { count: number };
    return row.count;
  },

  findUserByEmail(email: string) {
    return db
      .prepare(`SELECT id, email, password_hash, password_salt, status FROM users WHERE email = ?`)
      .get(email.toLowerCase()) as
      | { id: number; email: string; password_hash: string; password_salt: string; status: string }
      | undefined;
  },

  findUserCredentialsById(userId: number) {
    return db
      .prepare(`SELECT id, email, password_hash, password_salt FROM users WHERE id = ?`)
      .get(userId) as { id: number; email: string; password_hash: string; password_salt: string } | undefined;
  },

  getUserById(userId: number): AuthUser | null {
    const row = db
      .prepare(`
        SELECT u.id, u.role_id, r.slug AS role_slug, r.name AS role_name,
               u.first_name, u.last_name, u.email, u.email_verified_at,
               u.status, u.payment_status, u.paid_at,
               u.theme_mode, u.theme_accent, u.notification_prefs
        FROM users u
        JOIN roles r ON r.id = u.role_id
        WHERE u.id = ?
      `)
      .get(userId) as Record<string, unknown> | undefined;

    if (!row) return null;

    const perms = db
      .prepare(`
        SELECT p.slug
        FROM role_permissions rp
        JOIN permissions p ON p.id = rp.permission_id
        WHERE rp.role_id = ?
      `)
      .all(Number(row.role_id)) as Array<{ slug: string }>;

    let notificationPrefs: Record<string, boolean> = {
      semesters: true,
      subjects: true,
      notes: true,
      documents: true,
      admin: true,
      push: false,
    };
    try {
      notificationPrefs = { ...notificationPrefs, ...JSON.parse(String(row.notification_prefs || '{}')) };
    } catch {
      // keep default
    }

    const roleSlug = (row.role_slug as 'student' | 'admin') || 'student';
    const rawPaymentStatus = String(row.payment_status || 'unpaid');
    const paymentStatus: AuthUser['paymentStatus'] =
      roleSlug === 'admin'
        ? 'exempt'
        : rawPaymentStatus === 'paid' || rawPaymentStatus === 'pending' || rawPaymentStatus === 'rejected'
          ? rawPaymentStatus
          : 'unpaid';
    const hasPaidAccess = roleSlug === 'admin' || paymentStatus === 'paid';

    return {
      id: Number(row.id),
      roleId: Number(row.role_id),
      roleSlug,
      roleName: String(row.role_name),
      firstName: String(row.first_name),
      lastName: String(row.last_name),
      email: String(row.email),
      emailVerifiedAt: row.email_verified_at ? String(row.email_verified_at) : null,
      status: (row.status as 'active' | 'suspended') || 'active',
      paymentStatus,
      paidAt: row.paid_at ? String(row.paid_at) : null,
      hasPaidAccess,
      themeMode: (row.theme_mode as 'light' | 'dark' | 'system') || 'system',
      themeAccent: String(row.theme_accent || 'electric-blue'),
      notificationPrefs,
      permissions: perms.map((p) => p.slug),
    };
  },

  /**
   * Atomically creates a user account inside a write-locked SQLite transaction
   * to eliminate race conditions on duplicate emails and one-time initial admin claims.
   */
  createUserAccountAtomic(input: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
    requestAdmin: boolean;
    adminPasscode: string;
    envPasscode: string;
  }):
    | { ok: true; userId: number; roleSlug: 'student' | 'admin'; verificationToken: string }
    | { ok: false; status: number; error: string } {
    const normalizedEmail = input.email.toLowerCase();
    const { hash, salt } = AuthModel.hashPassword(input.password);
    const rawVerificationToken = AuthModel.generateRawToken().slice(0, 24);
    const verificationTokenHash = AuthModel.hashToken(rawVerificationToken);

    db.exec('BEGIN IMMEDIATE');
    try {
      const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(normalizedEmail);
      if (existing) {
        db.exec('ROLLBACK');
        return { ok: false, status: 409, error: 'Un compte existe déjà avec cette adresse e-mail.' };
      }

      const adminCount = AuthModel.countAdmins();
      if (adminCount === 0 && !input.requestAdmin) {
        db.exec('ROLLBACK');
        return {
          ok: false,
          status: 409,
          error: 'Configuration initiale requise : créez d’abord le compte administrateur de SORA.',
        };
      }

      let roleSlug: 'student' | 'admin' = 'student';
      if (input.requestAdmin) {
        if (input.envPasscode) {
          const a = Buffer.from(input.adminPasscode, 'utf8');
          const b = Buffer.from(input.envPasscode, 'utf8');
          const valid = a.length === b.length && crypto.timingSafeEqual(a, b);
          if (!valid) {
            db.exec('ROLLBACK');
            return { ok: false, status: 403, error: 'Code administrateur invalide.' };
          }
          roleSlug = 'admin';
        } else {
          if (adminCount === 0) {
            roleSlug = 'admin';
          } else {
            db.exec('ROLLBACK');
            return {
              ok: false,
              status: 403,
              error: 'La configuration initiale administrateur est déjà verrouillée.',
            };
          }
        }
      }

      const roleRow = db.prepare(`SELECT id FROM roles WHERE slug = ?`).get(roleSlug) as { id: number };
      const initialPaymentStatus = roleSlug === 'admin' ? 'exempt' : 'unpaid';

      const userRes = db
        .prepare(`
          INSERT INTO users (role_id, first_name, last_name, email, password_hash, password_salt, verification_token, payment_status, last_login_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        `)
        .run(
          roleRow.id,
          input.firstName,
          input.lastName,
          normalizedEmail,
          hash,
          salt,
          verificationTokenHash,
          initialPaymentStatus
        );
      const userId = Number(userRes.lastInsertRowid);

      const appSettings = db.prepare(`SELECT default_quota_mb FROM application_settings WHERE id = 1`).get() as
        | { default_quota_mb: number }
        | undefined;
      const quotaBytes = (appSettings?.default_quota_mb ?? 500) * 1024 * 1024;
      db.prepare(`INSERT INTO storage_quotas (user_id, quota_bytes, used_bytes) VALUES (?, ?, 0)`).run(userId, quotaBytes);

      db.exec('COMMIT');
      return { ok: true, userId, roleSlug, verificationToken: rawVerificationToken };
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // already rolled back
      }
      throw err;
    }
  },

  setupAcademicSpace(
    userId: number,
    data: {
      institution_name: string;
      country: string;
      study_level: string;
      field_of_study: string;
      specialty: string;
      academic_year: string;
      seed_starter: boolean;
    }
  ) {
    db.prepare(`INSERT OR IGNORE INTO institutions (name, country) VALUES (?, ?)`).run(data.institution_name, data.country);
    const inst = db.prepare(`SELECT id FROM institutions WHERE name = ?`).get(data.institution_name) as
      | { id: number }
      | undefined;

    db.prepare(`
      INSERT INTO academic_profiles (user_id, institution_id, institution_name, country, study_level, field_of_study, specialty, current_academic_year)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET
        institution_id = excluded.institution_id,
        institution_name = excluded.institution_name,
        country = excluded.country,
        study_level = excluded.study_level,
        field_of_study = excluded.field_of_study,
        specialty = excluded.specialty,
        current_academic_year = excluded.current_academic_year,
        updated_at = datetime('now')
    `).run(
      userId,
      inst?.id ?? null,
      data.institution_name,
      data.country,
      data.study_level,
      data.field_of_study,
      data.specialty,
      data.academic_year
    );

    const existingYears = db
      .prepare(`SELECT COUNT(*) AS count FROM academic_years WHERE user_id = ?`)
      .get(userId) as { count: number };

    if (existingYears.count === 0) {
      if (data.seed_starter) {
        seedStarterAcademicSpace(userId, data.academic_year, data.field_of_study);
      } else {
        db.prepare(`INSERT INTO academic_years (user_id, label, is_current) VALUES (?, ?, 1)`).run(
          userId,
          data.academic_year
        );
      }
    }

    return AuthModel.getAcademicProfile(userId);
  },

  getAcademicProfile(userId: number) {
    return db.prepare(`SELECT * FROM academic_profiles WHERE user_id = ?`).get(userId) || null;
  },

  isMaintenanceMode(): boolean {
    const settings = db.prepare(`SELECT maintenance_mode FROM application_settings WHERE id = 1`).get() as
      | { maintenance_mode: number }
      | undefined;
    return settings?.maintenance_mode === 1;
  },

  touchLastLogin(userId: number): void {
    db.prepare(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`).run(userId);
  },

  createSession(userId: number, userAgent: string, ip: string): { token: string; expiresAt: string } {
    // Prune expired sessions and enforce max concurrent sessions per user
    db.prepare(`DELETE FROM sessions WHERE expires_at < ?`).run(new Date().toISOString());

    const rawToken = AuthModel.generateRawToken();
    const tokenHash = AuthModel.hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString();
    db.prepare(`
      INSERT INTO sessions (user_id, token_hash, user_agent, ip_address, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(userId, tokenHash, userAgent.slice(0, 255), ip.slice(0, 64), expiresAt);

    db.prepare(`
      DELETE FROM sessions
      WHERE user_id = ?
        AND id NOT IN (
          SELECT id FROM sessions WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?
        )
    `).run(userId, userId, MAX_ACTIVE_SESSIONS_PER_USER);

    return { token: rawToken, expiresAt };
  },

  findSessionByHash(tokenHash: string) {
    return db
      .prepare(`SELECT user_id, expires_at FROM sessions WHERE token_hash = ?`)
      .get(tokenHash) as { user_id: number; expires_at: string } | undefined;
  },

  deleteSessionByHash(tokenHash: string): void {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
  },

  listUserSessions(userId: number) {
    return db
      .prepare(`SELECT id, user_agent, ip_address, expires_at, created_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC`)
      .all(userId);
  },

  revokeUserSession(sessionId: number, userId: number): void {
    db.prepare(`DELETE FROM sessions WHERE id = ? AND user_id = ?`).run(sessionId, userId);
  },

  verifyEmailToken(userId: number, token: string): boolean {
    const row = db.prepare(`SELECT verification_token FROM users WHERE id = ?`).get(userId) as
      | { verification_token: string | null }
      | undefined;
    if (!row?.verification_token) return false;

    const stored = row.verification_token;
    // Support both SHA-256 hashed tokens (new accounts) and legacy tokens safely in constant time
    const candidate = stored.length === 64 ? AuthModel.hashToken(token) : token;
    const a = Buffer.from(stored, 'utf8');
    const b = Buffer.from(candidate, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

    db.prepare(`UPDATE users SET email_verified_at = datetime('now'), verification_token = NULL WHERE id = ?`).run(userId);
    return true;
  },

  createPasswordResetCode(userId: number): string {
    // Invalidate any previously issued unused reset codes for this user
    db.prepare(`DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL`).run(userId);

    const rawResetToken = AuthModel.generateRawToken().slice(0, 12).toUpperCase();
    const expiresAt = new Date(Date.now() + 1000 * 60 * 30).toISOString();
    db.prepare(`INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)`).run(
      userId,
      AuthModel.hashToken(rawResetToken),
      expiresAt
    );
    return rawResetToken;
  },

  resetPasswordWithCode(userId: number, code: string, newPassword: string): boolean {
    const reset = db
      .prepare(`SELECT id, expires_at, used_at FROM password_resets WHERE user_id = ? AND token_hash = ?`)
      .get(userId, AuthModel.hashToken(code.trim().toUpperCase())) as
      | { id: number; expires_at: string; used_at: string | null }
      | undefined;

    if (!reset || reset.used_at || new Date(reset.expires_at).getTime() < Date.now()) {
      return false;
    }

    const { hash, salt } = AuthModel.hashPassword(newPassword);
    db.prepare(`UPDATE users SET password_hash = ?, password_salt = ?, updated_at = datetime('now') WHERE id = ?`).run(
      hash,
      salt,
      userId
    );
    db.prepare(`UPDATE password_resets SET used_at = datetime('now') WHERE id = ?`).run(reset.id);
    db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(userId);
    return true;
  },

  changePassword(
    userId: number,
    currentPassword: string,
    newPassword: string,
    keepSessionTokenHash?: string
  ): boolean {
    const creds = AuthModel.findUserCredentialsById(userId);
    if (!creds || !AuthModel.verifyPassword(currentPassword, creds.password_hash, creds.password_salt)) {
      return false;
    }
    const { hash, salt } = AuthModel.hashPassword(newPassword);
    db.prepare(`UPDATE users SET password_hash = ?, password_salt = ?, updated_at = datetime('now') WHERE id = ?`).run(
      hash,
      salt,
      userId
    );
    if (keepSessionTokenHash) {
      db.prepare(`DELETE FROM sessions WHERE user_id = ? AND token_hash != ?`).run(userId, keepSessionTokenHash);
    } else {
      db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(userId);
    }
    return true;
  },

  updateProfile(
    userId: number,
    d: {
      first_name?: string;
      last_name?: string;
      institution_name?: string;
      country?: string;
      study_level?: string;
      field_of_study?: string;
      specialty?: string;
      current_academic_year?: string;
      bio?: string;
      theme_mode?: 'light' | 'dark' | 'system';
      theme_accent?: string;
      notification_prefs?: Record<string, boolean>;
    }
  ) {
    if (d.first_name || d.last_name || d.theme_mode || d.theme_accent || d.notification_prefs) {
      db.prepare(`
        UPDATE users
        SET first_name = COALESCE(?, first_name),
            last_name = COALESCE(?, last_name),
            theme_mode = COALESCE(?, theme_mode),
            theme_accent = COALESCE(?, theme_accent),
            notification_prefs = COALESCE(?, notification_prefs),
            updated_at = datetime('now')
        WHERE id = ?
      `).run(
        d.first_name ?? null,
        d.last_name ?? null,
        d.theme_mode ?? null,
        d.theme_accent ?? null,
        d.notification_prefs ? JSON.stringify(d.notification_prefs) : null,
        userId
      );
    }

    if (
      d.institution_name !== undefined ||
      d.country !== undefined ||
      d.study_level !== undefined ||
      d.field_of_study !== undefined ||
      d.specialty !== undefined ||
      d.current_academic_year !== undefined ||
      d.bio !== undefined
    ) {
      db.prepare(`
        UPDATE academic_profiles
        SET institution_name = COALESCE(?, institution_name),
            country = COALESCE(?, country),
            study_level = COALESCE(?, study_level),
            field_of_study = COALESCE(?, field_of_study),
            specialty = COALESCE(?, specialty),
            current_academic_year = COALESCE(?, current_academic_year),
            bio = COALESCE(?, bio),
            updated_at = datetime('now')
        WHERE user_id = ?
      `).run(
        d.institution_name ?? null,
        d.country ?? null,
        d.study_level ?? null,
        d.field_of_study ?? null,
        d.specialty ?? null,
        d.current_academic_year ?? null,
        d.bio ?? null,
        userId
      );
    }

    return {
      user: AuthModel.getUserById(userId),
      profile: AuthModel.getAcademicProfile(userId),
    };
  },
};
