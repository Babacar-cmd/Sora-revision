import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';

export type DbUser = typeof users.$inferSelect;

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: DbUser;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Jeton d’authentification manquant.' });
    return;
  }

  try {
    req.user = await adminAuth.verifyIdToken(token);
    next();
    return;
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Session invalide ou expirée. Veuillez vous reconnecter.' });
    return;
  }
};

export const requireDbUser = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  if (!req.user?.uid) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }
  try {
    const [found] = await db.select().from(users).where(eq(users.uid, req.user.uid)).limit(1);
    if (!found) {
      res.status(401).json({ error: 'Compte SORA introuvable. Veuillez vous reconnecter.' });
      return;
    }
    if (found.status === 'suspended') {
      res.status(403).json({ error: 'Votre compte est temporairement suspendu. Contactez l’administrateur SORA.' });
      return;
    }
    req.dbUser = found;
    next();
    return;
  } catch (error) {
    console.error('Database user lookup failed:', error);
    res.status(500).json({ error: 'Erreur de base de données. Veuillez réessayer.' });
    return;
  }
};

export const requirePaidOrAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void => {
  if (!req.dbUser) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }
  if (req.dbUser.roleSlug !== 'admin' && !req.dbUser.hasPaidAccess) {
    res.status(403).json({ error: 'Activation requise (15 000 FCFA via Wave ou Orange Money).' });
    return;
  }
  next();
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void => {
  if (!req.dbUser) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }
  if (req.dbUser.roleSlug !== 'admin') {
    res.status(403).json({ error: 'Accès réservé aux administrateurs SORA.' });
    return;
  }
  next();
};
