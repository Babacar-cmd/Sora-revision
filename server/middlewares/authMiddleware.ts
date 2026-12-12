import type { NextFunction, Request, Response } from 'express';
import { AuthModel, type AuthUser } from '../models/AuthModel.ts';

export type { AuthUser };

export interface AuthedRequest extends Request {
  user?: AuthUser;
  sessionTokenHash?: string;
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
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

  const tokenHash = AuthModel.hashToken(rawToken);
  const session = AuthModel.findSessionByHash(tokenHash);

  if (!session || new Date(session.expires_at).getTime() < Date.now()) {
    if (session) {
      AuthModel.deleteSessionByHash(tokenHash);
    }
    res.status(401).json({ error: 'Session expirée ou invalide.' });
    return;
  }

  const user = AuthModel.getUserById(session.user_id);
  if (!user) {
    res.status(401).json({ error: 'Compte introuvable.' });
    return;
  }

  if (user.status === 'suspended') {
    res.status(403).json({ error: 'Ce compte est actuellement suspendu. Contactez un administrateur.' });
    return;
  }

  if (AuthModel.isMaintenanceMode() && user.roleSlug !== 'admin') {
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
      'Un versement validé de 15 000 FCFA via Wave ou Orange Money au +221 78 454 47 15 est requis pour accéder aux fonctionnalités de SORA.',
  });
}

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
