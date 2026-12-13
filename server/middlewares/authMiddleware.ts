import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { AuthModel, type AuthUser } from '../models/AuthModel.ts';

export type { AuthUser };

export interface AuthedRequest extends Request {
  user?: AuthUser;
  sessionTokenHash?: string;
}

// Ephemeral server-side signing secret for short-lived, resource-scoped media tokens
const MEDIA_SIGNING_SECRET =
  (process.env.SORA_SIGNING_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');

export function parsePositiveIntId(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const n = Number(raw.trim());
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  }
  return null;
}

export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  if (!rawUrl || rawUrl.length > 2048 || /[\u0000-\u001F\u007F]/.test(rawUrl)) {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    return Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function isSafeHttpsUrl(rawUrl: string): boolean {
  if (!isSafeHttpUrl(rawUrl)) return false;
  try {
    return new URL(rawUrl).protocol === 'https:';
  } catch {
    return false;
  }
}

export function createScopedMediaToken(params: {
  userId: number;
  resourceType: 'document' | 'video';
  resourceId: number;
  ttlSeconds?: number;
}): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + (params.ttlSeconds ?? 300) * 1000;
  const payload = `${params.userId}:${params.resourceType}:${params.resourceId}:${expiresAt}`;
  const sig = crypto.createHmac('sha256', MEDIA_SIGNING_SECRET).update(payload).digest('base64url');
  const encodedPayload = Buffer.from(payload, 'utf8').toString('base64url');
  return { token: `${encodedPayload}.${sig}`, expiresAt };
}

export function verifyScopedMediaToken(
  rawToken: string,
  expectedType: 'document' | 'video',
  expectedId: number
): { userId: number } | null {
  const parts = rawToken.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) return null;

  let payload: string;
  try {
    payload = Buffer.from(encodedPayload, 'base64url').toString('utf8');
  } catch {
    return null;
  }

  const expectedSig = crypto.createHmac('sha256', MEDIA_SIGNING_SECRET).update(payload).digest('base64url');
  const sigA = Buffer.from(providedSig, 'utf8');
  const sigB = Buffer.from(expectedSig, 'utf8');
  if (sigA.length !== sigB.length || !crypto.timingSafeEqual(sigA, sigB)) {
    return null;
  }

  const fields = payload.split(':');
  if (fields.length !== 4) return null;
  const userId = parsePositiveIntId(fields[0]);
  const resourceType = fields[1];
  const resourceId = parsePositiveIntId(fields[2]);
  const expiresAt = Number(fields[3]);

  if (!userId || !resourceId || !Number.isFinite(expiresAt) || expiresAt < Date.now()) {
    return null;
  }
  if (resourceType !== expectedType || resourceId !== expectedId) {
    return null;
  }

  return { userId };
}

function attachAuthenticatedUser(userId: number, res: Response): AuthUser | null {
  const user = AuthModel.getUserById(userId);
  if (!user) {
    res.status(401).json({ error: 'Compte introuvable.' });
    return null;
  }
  if (user.status === 'suspended') {
    res.status(403).json({ error: 'Ce compte est actuellement suspendu. Contactez un administrateur.' });
    return null;
  }
  if (AuthModel.isMaintenanceMode() && user.roleSlug !== 'admin') {
    res.status(503).json({ error: 'La plateforme SORA est temporairement en maintenance.' });
    return null;
  }
  return user;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization || '';
  const rawToken = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

  if (!rawToken || rawToken.length < 32 || rawToken.length > 256) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }

  const tokenHash = AuthModel.hashToken(rawToken);
  const session = AuthModel.findSessionByHash(tokenHash);

  if (!session || new Date(session.expires_at).getTime() < Date.now()) {
    if (session) {
      AuthModel.deleteSessionByHash(tokenHash);
    }
    res.status(401).json({ error: 'Session expirée ou invalide.' });
    return;
  }

  const user = attachAuthenticatedUser(session.user_id, res);
  if (!user) return;

  req.user = user;
  req.sessionTokenHash = tokenHash;
  next();
}

/**
 * Allows either standard Authorization: Bearer authentication OR a short-lived
 * HMAC-signed media token strictly scoped to a specific document/video ID.
 * Master session tokens are never accepted in query parameters.
 */
export function requireMediaAccess(resourceType: 'document' | 'video') {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const header = req.headers.authorization || '';
    if (header.startsWith('Bearer ')) {
      requireAuth(req, res, () => {
        requirePaidAccess(req, res, next);
      });
      return;
    }

    const resourceId = parsePositiveIntId(req.params.id);
    const mediaToken = typeof req.query.mt === 'string' ? req.query.mt.trim() : '';
    if (!resourceId || !mediaToken) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }

    const verified = verifyScopedMediaToken(mediaToken, resourceType, resourceId);
    if (!verified) {
      res.status(401).json({ error: 'Lien temporaire expiré ou invalide.' });
      return;
    }

    const user = attachAuthenticatedUser(verified.userId, res);
    if (!user) return;

    req.user = user;
    requirePaidAccess(req, res, next);
  };
}

export function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.roleSlug !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux administrateurs.' });
    return;
  }
  next();
}

export function requirePaidAccess(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }
  if (req.user.roleSlug === 'admin' || req.user.hasPaidAccess) {
    next();
    return;
  }
  res.status(402).json({
    code: 'PAYMENT_REQUIRED',
    paymentStatus: req.user.paymentStatus,
    error:
      'Un règlement validé de 15 000 FCFA via Wave ou Orange Money (SORA · Compte Marchand Officiel) est requis pour accéder aux fonctionnalités de SORA.',
  });
}

const MAX_RATE_BUCKETS = 10000;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function pruneExpiredBuckets(now: number): void {
  if (rateBuckets.size < 500) return;
  for (const [k, v] of rateBuckets.entries()) {
    if (v.resetAt <= now) {
      rateBuckets.delete(k);
    }
  }
  if (rateBuckets.size > MAX_RATE_BUCKETS) {
    const overflow = rateBuckets.size - MAX_RATE_BUCKETS;
    let removed = 0;
    for (const k of rateBuckets.keys()) {
      rateBuckets.delete(k);
      removed += 1;
      if (removed >= overflow) break;
    }
  }
}

export function rateLimit(
  maxRequests: number,
  windowMs: number,
  keyFn?: (req: Request) => string
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    pruneExpiredBuckets(now);

    const ip = req.ip || 'unknown';
    const customSuffix = keyFn ? keyFn(req) : '';
    const key = `${ip}:${req.baseUrl}${req.path}:${customSuffix}`;
    const bucket = rateBuckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (bucket.count >= maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: 'Trop de tentatives. Veuillez réessayer dans quelques instants.',
      });
      return;
    }

    bucket.count += 1;
    next();
  };
}
