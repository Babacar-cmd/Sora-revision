import 'dotenv/config';
import express from 'express';
import { timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import {
  createSession,
  generateRawToken,
  getUserById,
  hashPassword,
  hashToken,
  rateLimit,
  requireAuth,
  verifyPassword,
  type AuthedRequest,
} from './server/auth.ts';
import { db, logActivity, seedStarterAcademicSpace } from './server/db.ts';
import { academicsRouter } from './server/routes/academics.ts';
import { resourcesRouter } from './server/routes/resources.ts';
import { adminRouter } from './server/routes/admin.ts';

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '4mb' }));

// Security headers (iframe-compatible)
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

// Public platform metadata & institutions list
app.get('/api/public/config', (_req, res) => {
  const settings = db
    .prepare(
      `SELECT app_name, slogan, logo_url, primary_color, accent_color, max_file_size_mb, allowed_extensions, maintenance_mode, general_announcement, terms_of_service FROM application_settings WHERE id = 1`
    )
    .get();
  const institutions = db.prepare(`SELECT id, name, country, city FROM institutions ORDER BY name ASC`).all();
  const adminCountRow = db
    .prepare(`SELECT COUNT(*) AS count FROM users u JOIN roles r ON r.id = u.role_id WHERE r.slug = 'admin'`)
    .get() as { count: number };

  res.json({
    settings,
    institutions,
    adminBootstrapAvailable: adminCountRow.count === 0 || Boolean(process.env.SORA_ADMIN_PASSCODE?.trim()),
    adminPasscodeConfigured: Boolean(process.env.SORA_ADMIN_PASSCODE?.trim()),
    hasAdminAccount: adminCountRow.count > 0,
  });
});

// ======================= AUTHENTICATION =======================
const registerSchema = z.object({
  first_name: z.string().trim().min(2).max(80),
  last_name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128),
  as_admin: z.boolean().optional().default(false),
  admin_passcode: z.string().max(128).optional().default(''),
});

const setupSpaceSchema = z.object({
  institution_name: z.string().trim().min(2).max(160),
  country: z.string().trim().min(2).max(80),
  study_level: z.string().trim().min(2).max(80),
  field_of_study: z.string().trim().min(2).max(120),
  specialty: z.string().trim().max(120).optional().default(''),
  academic_year: z.string().trim().min(4).max(40),
  seed_starter: z.boolean().optional().default(true),
});

app.post('/api/auth/register', rateLimit(20, 10 * 60 * 1000), (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Veuillez vérifier tous les champs du formulaire (mot de passe de 8 caractères minimum).' });
  }

  const data = parsed.data;
  const existing = db.prepare(`SELECT id FROM users WHERE email = ?`).get(data.email.toLowerCase());
  if (existing) {
    return res.status(409).json({ error: 'Un compte existe déjà avec cette adresse e-mail.' });
  }

  let roleSlug: 'student' | 'admin' = 'student';
  if (data.as_admin) {
    const envPasscode = (process.env.SORA_ADMIN_PASSCODE || '').trim();
    const adminCountRow = db
      .prepare(`SELECT COUNT(*) AS count FROM users u JOIN roles r ON r.id = u.role_id WHERE r.slug = 'admin'`)
      .get() as { count: number };

    if (envPasscode) {
      const a = Buffer.from(data.admin_passcode);
      const b = Buffer.from(envPasscode);
      const valid = a.length === b.length && timingSafeEqual(a, b);
      if (!valid) {
        return res.status(403).json({ error: 'Code administrateur invalide.' });
      }
      roleSlug = 'admin';
    } else if (adminCountRow.count === 0) {
      // First-run admin bootstrap (locks automatically once claimed)
      roleSlug = 'admin';
    } else {
      return res.status(403).json({ error: 'La configuration initiale administrateur est déjà verrouillée.' });
    }
  }

  const roleRow = db.prepare(`SELECT id FROM roles WHERE slug = ?`).get(roleSlug) as { id: number };
  const { hash, salt } = hashPassword(data.password);
  const verificationToken = generateRawToken().slice(0, 24);

  const userRes = db
    .prepare(`
      INSERT INTO users (role_id, first_name, last_name, email, password_hash, password_salt, verification_token, last_login_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `)
    .run(roleRow.id, data.first_name, data.last_name, data.email.toLowerCase(), hash, salt, verificationToken);
  const userId = Number(userRes.lastInsertRowid);

  const appSettings = db.prepare(`SELECT default_quota_mb FROM application_settings WHERE id = 1`).get() as
    | { default_quota_mb: number }
    | undefined;
  const quotaBytes = (appSettings?.default_quota_mb ?? 500) * 1024 * 1024;
  db.prepare(`INSERT INTO storage_quotas (user_id, quota_bytes, used_bytes) VALUES (?, ?, 0)`).run(userId, quotaBytes);

  const session = createSession(userId, req.headers['user-agent'] || '', req.ip || '');
  const user = getUserById(userId);

  logActivity({
    userId,
    actorEmail: data.email.toLowerCase(),
    actorRole: roleSlug,
    action: 'register',
    entityType: 'user',
    entityId: userId,
    details: `Création de compte (${roleSlug})`,
  });

  res.status(201).json({
    token: session.token,
    expiresAt: session.expiresAt,
    user,
    profile: null,
    verificationToken,
  });
});

app.post('/api/auth/setup-space', requireAuth, (req: AuthedRequest, res) => {
  const parsed = setupSpaceSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Veuillez renseigner tous les champs requis pour créer votre espace.' });
  }

  const userId = req.user!.id;
  const data = parsed.data;

  // Upsert institution catalog cleanly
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
      db.prepare(`INSERT INTO academic_years (user_id, label, is_current) VALUES (?, ?, 1)`).run(userId, data.academic_year);
    }
  }

  const user = getUserById(userId);
  const profile = db.prepare(`SELECT * FROM academic_profiles WHERE user_id = ?`).get(userId);

  logActivity({
    userId,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'create_space',
    entityType: 'academic_profile',
    entityId: userId,
    details: `Création de l'espace académique — ${data.institution_name} (${data.field_of_study})`,
  });

  res.status(201).json({ user, profile });
});

app.post('/api/auth/login', rateLimit(25, 10 * 60 * 1000), (req, res) => {
  const parsed = z
    .object({ email: z.string().trim().email(), password: z.string().min(1) })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Identifiants invalides.' });

  const row = db
    .prepare(`SELECT id, email, password_hash, password_salt, status FROM users WHERE email = ?`)
    .get(parsed.data.email.toLowerCase()) as
    | { id: number; email: string; password_hash: string; password_salt: string; status: string }
    | undefined;

  if (!row || !verifyPassword(parsed.data.password, row.password_hash, row.password_salt)) {
    return res.status(401).json({ error: 'Adresse e-mail ou mot de passe incorrect.' });
  }
  if (row.status === 'suspended') {
    return res.status(403).json({ error: 'Ce compte a été suspendu par un administrateur.' });
  }

  const user = getUserById(row.id)!;
  const settings = db.prepare(`SELECT maintenance_mode FROM application_settings WHERE id = 1`).get() as
    | { maintenance_mode: number }
    | undefined;
  if (settings?.maintenance_mode === 1 && user.roleSlug !== 'admin') {
    return res.status(503).json({ error: 'La plateforme est actuellement en mode maintenance.' });
  }

  db.prepare(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`).run(row.id);
  const session = createSession(row.id, req.headers['user-agent'] || '', req.ip || '');
  const profile = db.prepare(`SELECT * FROM academic_profiles WHERE user_id = ?`).get(row.id);

  logActivity({
    userId: row.id,
    actorEmail: user.email,
    actorRole: user.roleSlug,
    action: 'login',
    entityType: 'session',
    details: 'Connexion à SORA',
  });

  res.json({ token: session.token, expiresAt: session.expiresAt, user, profile });
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  if (req.sessionTokenHash) {
    db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(req.sessionTokenHash);
  }
  logActivity({
    userId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleSlug,
    action: 'logout',
    entityType: 'session',
    details: 'Déconnexion',
  });
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  const profile = db.prepare(`SELECT * FROM academic_profiles WHERE user_id = ?`).get(req.user!.id);
  const sessions = db
    .prepare(`SELECT id, user_agent, ip_address, expires_at, created_at FROM sessions WHERE user_id = ? ORDER BY created_at DESC`)
    .all(req.user!.id);
  res.json({ user: req.user, profile, sessions });
});

app.post('/api/auth/verify-email', requireAuth, (req: AuthedRequest, res) => {
  const parsed = z.object({ token: z.string().trim().min(4) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Code de vérification invalide.' });

  const row = db.prepare(`SELECT verification_token FROM users WHERE id = ?`).get(req.user!.id) as
    | { verification_token: string | null }
    | undefined;
  if (!row || row.verification_token !== parsed.data.token) {
    return res.status(400).json({ error: 'Code de vérification incorrect.' });
  }

  db.prepare(`UPDATE users SET email_verified_at = datetime('now'), verification_token = NULL WHERE id = ?`).run(
    req.user!.id
  );
  res.json({ verified: true, user: getUserById(req.user!.id) });
});

app.post('/api/auth/forgot-password', rateLimit(10, 10 * 60 * 1000), (req, res) => {
  const parsed = z.object({ email: z.string().trim().email() }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Adresse e-mail invalide.' });

  const user = db.prepare(`SELECT id FROM users WHERE email = ?`).get(parsed.data.email.toLowerCase()) as
    | { id: number }
    | undefined;
  if (!user) {
    // Do not leak whether email exists
    return res.json({ message: 'Si un compte correspond à cette adresse, un code de réinitialisation a été généré.' });
  }

  const rawResetToken = generateRawToken().slice(0, 12).toUpperCase();
  const expiresAt = new Date(Date.now() + 1000 * 60 * 30).toISOString();
  db.prepare(`INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)`).run(
    user.id,
    hashToken(rawResetToken),
    expiresAt
  );

  res.json({
    message: 'Code de réinitialisation généré (valable 30 minutes).',
    // Displayed in preview mode when no SMTP provider is connected
    previewResetCode: rawResetToken,
  });
});

app.post('/api/auth/reset-password', rateLimit(10, 10 * 60 * 1000), (req, res) => {
  const parsed = z
    .object({ email: z.string().trim().email(), code: z.string().trim().min(6), new_password: z.string().min(8).max(128) })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Paramètres invalides (8 caractères minimum).' });

  const user = db.prepare(`SELECT id, email FROM users WHERE email = ?`).get(parsed.data.email.toLowerCase()) as
    | { id: number; email: string }
    | undefined;
  if (!user) return res.status(400).json({ error: 'Code invalide ou expiré.' });

  const reset = db
    .prepare(`SELECT id, expires_at, used_at FROM password_resets WHERE user_id = ? AND token_hash = ?`)
    .get(user.id, hashToken(parsed.data.code.toUpperCase())) as
    | { id: number; expires_at: string; used_at: string | null }
    | undefined;

  if (!reset || reset.used_at || new Date(reset.expires_at).getTime() < Date.now()) {
    return res.status(400).json({ error: 'Code invalide ou expiré.' });
  }

  const { hash, salt } = hashPassword(parsed.data.new_password);
  db.prepare(`UPDATE users SET password_hash = ?, password_salt = ?, updated_at = datetime('now') WHERE id = ?`).run(
    hash,
    salt,
    user.id
  );
  db.prepare(`UPDATE password_resets SET used_at = datetime('now') WHERE id = ?`).run(reset.id);
  db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(user.id);

  logActivity({
    userId: user.id,
    actorEmail: user.email,
    action: 'password_reset',
    entityType: 'user',
    entityId: user.id,
    details: 'Réinitialisation du mot de passe réussie',
  });

  res.json({ ok: true });
});

app.patch('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
  const parsed = z
    .object({
      first_name: z.string().trim().min(2).max(80).optional(),
      last_name: z.string().trim().min(2).max(80).optional(),
      institution_name: z.string().trim().min(2).max(160).optional(),
      country: z.string().trim().max(80).optional(),
      study_level: z.string().trim().max(80).optional(),
      field_of_study: z.string().trim().max(120).optional(),
      specialty: z.string().trim().max(120).optional(),
      current_academic_year: z.string().trim().max(40).optional(),
      bio: z.string().max(400).optional(),
      theme_mode: z.enum(['light', 'dark', 'system']).optional(),
      theme_accent: z.enum(['electric-blue', 'academic-violet', 'midnight-navy', 'emerald']).optional(),
      notification_prefs: z.record(z.string(), z.boolean()).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Données de profil invalides.' });

  const userId = req.user!.id;
  const d = parsed.data;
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

  res.json({
    user: getUserById(userId),
    profile: db.prepare(`SELECT * FROM academic_profiles WHERE user_id = ?`).get(userId),
  });
});

app.delete('/api/auth/sessions/:id', requireAuth, (req: AuthedRequest, res) => {
  db.prepare(`DELETE FROM sessions WHERE id = ? AND user_id = ?`).run(Number(req.params.id), req.user!.id);
  res.json({ revoked: true });
});

// Mount domain routers
app.use('/api', academicsRouter);
app.use('/api', resourcesRouter);
app.use('/api/admin', adminRouter);

// API 404 fallback
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Endpoint introuvable.' });
});

// Error handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[SORA API Error]', err.message);
  res.status(500).json({ error: 'Une erreur serveur est survenue.' });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (isProd && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SORA server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
