import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from './db.ts';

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
  themeMode: 'light' | 'dark' | 'system';
  themeAccent: string;
  notificationPrefs: Record<string, boolean>;
  permissions: string[];
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
  sessionTokenHash?: string;
}

export function hashPassword(password: string, existingSalt?: string): { hash: string; salt: string } {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash: derived, salt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const candidate = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(storedHash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateRawToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function createSession(userId: number, userAgent: string, ip: string): { token: string; expiresAt: string } {
  const rawToken = generateRawToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString(); // 14 days
  db.prepare(`
    INSERT INTO sessions (user_id, token_hash, user_agent, ip_address, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(userId, tokenHash, userAgent.slice(0, 255), ip.slice(0, 64), expiresAt);
  return { token: rawToken, expiresAt };
}

export function getUserById(userId: number): AuthUser | null {
  const row = db
    .prepare(`
      SELECT u.id, u.role_id, r.slug AS role_slug, r.name AS role_name,
             u.first_name, u.last_name, u.email, u.email_verified_at,
             u.status, u.theme_mode, u.theme_accent, u.notification_prefs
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

  return {
    id: Number(row.id),
    roleId: Number(row.role_id),
    roleSlug: (row.role_slug as 'student' | 'admin') || 'student',
    roleName: String(row.role_name),
    firstName: String(row.first_name),
    lastName: String(row.last_name),
    email: String(row.email),
    emailVerifiedAt: row.email_verified_at ? String(row.email_verified_at) : null,
    status: (row.status as 'active' | 'suspended') || 'active',
    themeMode: (row.theme_mode as 'light' | 'dark' | 'system') || 'system',
    themeAccent: String(row.theme_accent || 'electric-blue'),
    notificationPrefs,
    permissions: perms.map((p) => p.slug),
  };
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  let rawToken = '';
  if (header.startsWith('Bearer ')) {
    rawToken = header.slice(7).trim();
  } else if (
    typeof req.query.token === 'string' &&
    (req.path.includes('/download') || req.path.includes('/stream'))
  ) {
    rawToken = req.query.token.trim();
  }

  if (!rawToken) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }

  const tokenHash = hashToken(rawToken);
  const session = db
    .prepare(`SELECT user_id, expires_at FROM sessions WHERE token_hash = ?`)
    .get(tokenHash) as { user_id: number; expires_at: string } | undefined;

  if (!session || new Date(session.expires_at).getTime() < Date.now()) {
    if (session) {
      db.prepare(`DELETE FROM sessions WHERE token_hash = ?`).run(tokenHash);
    }
    res.status(401).json({ error: 'Session expirée ou invalide.' });
    return;
  }

  const user = getUserById(session.user_id);
  if (!user) {
    res.status(401).json({ error: 'Compte introuvable.' });
    return;
  }

  if (user.status === 'suspended') {
    res.status(403).json({ error: 'Ce compte est actuellement suspendu. Contactez un administrateur.' });
    return;
  }

  // Maintenance mode check (admins bypass maintenance)
  const settings = db.prepare(`SELECT maintenance_mode FROM application_settings WHERE id = 1`).get() as
    | { maintenance_mode: number }
    | undefined;
  if (settings?.maintenance_mode === 1 && user.roleSlug !== 'admin') {
    res.status(503).json({ error: 'La plateforme SORA est temporairement en maintenance.' });
    return;
  }

  req.user = user;
  req.sessionTokenHash = tokenHash;
  next();
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.roleSlug !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux administrateurs.' });
    return;
  }
  next();
}

// Simple in-memory sliding-window rate limiter for auth routes
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      res.status(429).json({ error: 'Trop de tentatives. Veuillez réessayer dans quelques instants.' });
      return;
    }
    bucket.count += 1;
    next();
  };
}
