import { timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { AuthModel } from '../models/AuthModel.ts';
import { logActivity } from '../models/database.ts';
import type { AuthedRequest } from '../middlewares/authMiddleware.ts';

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

export const AuthController = {
  getPublicConfig(_req: Request, res: Response) {
    const { settings, institutions, adminCount } = AuthModel.getPublicConfig();
    res.json({
      settings,
      institutions,
      adminBootstrapAvailable: adminCount === 0 || Boolean(process.env.SORA_ADMIN_PASSCODE?.trim()),
      adminPasscodeConfigured: Boolean(process.env.SORA_ADMIN_PASSCODE?.trim()),
      hasAdminAccount: adminCount > 0,
    });
  },

  register(req: Request, res: Response) {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Veuillez vérifier tous les champs du formulaire (mot de passe de 8 caractères minimum).' });
    }

    const data = parsed.data;
    if (AuthModel.findUserByEmail(data.email)) {
      return res.status(409).json({ error: 'Un compte existe déjà avec cette adresse e-mail.' });
    }

    let roleSlug: 'student' | 'admin' = 'student';
    if (data.as_admin) {
      const envPasscode = (process.env.SORA_ADMIN_PASSCODE || '').trim();
      const adminCount = AuthModel.countAdmins();

      if (envPasscode) {
        const a = Buffer.from(data.admin_passcode);
        const b = Buffer.from(envPasscode);
        const valid = a.length === b.length && timingSafeEqual(a, b);
        if (!valid) return res.status(403).json({ error: 'Code administrateur invalide.' });
        roleSlug = 'admin';
      } else if (adminCount === 0) {
        roleSlug = 'admin';
      } else {
        return res.status(403).json({ error: 'La configuration initiale administrateur est déjà verrouillée.' });
      }
    }

    const { userId, verificationToken } = AuthModel.createUserAccount({
      firstName: data.first_name,
      lastName: data.last_name,
      email: data.email,
      password: data.password,
      roleSlug,
    });

    const session = AuthModel.createSession(userId, req.headers['user-agent'] || '', req.ip || '');
    const user = AuthModel.getUserById(userId);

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
  },

  setupSpace(req: AuthedRequest, res: Response) {
    const parsed = setupSpaceSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Veuillez renseigner tous les champs requis pour créer votre espace.' });
    }

    const userId = req.user!.id;
    const profile = AuthModel.setupAcademicSpace(userId, parsed.data);
    const user = AuthModel.getUserById(userId);

    logActivity({
      userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'create_space',
      entityType: 'academic_profile',
      entityId: userId,
      details: `Création de l'espace académique — ${parsed.data.institution_name} (${parsed.data.field_of_study})`,
    });

    res.status(201).json({ user, profile });
  },

  login(req: Request, res: Response) {
    const parsed = z.object({ email: z.string().trim().email(), password: z.string().min(1) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Identifiants invalides.' });

    const row = AuthModel.findUserByEmail(parsed.data.email);
    if (!row || !AuthModel.verifyPassword(parsed.data.password, row.password_hash, row.password_salt)) {
      return res.status(401).json({ error: 'Adresse e-mail ou mot de passe incorrect.' });
    }
    if (row.status === 'suspended') {
      return res.status(403).json({ error: 'Ce compte a été suspendu par un administrateur.' });
    }

    const user = AuthModel.getUserById(row.id)!;
    if (AuthModel.isMaintenanceMode() && user.roleSlug !== 'admin') {
      return res.status(503).json({ error: 'La plateforme est actuellement en mode maintenance.' });
    }

    AuthModel.touchLastLogin(row.id);
    const session = AuthModel.createSession(row.id, req.headers['user-agent'] || '', req.ip || '');
    const profile = AuthModel.getAcademicProfile(row.id);

    logActivity({
      userId: row.id,
      actorEmail: user.email,
      actorRole: user.roleSlug,
      action: 'login',
      entityType: 'session',
      details: 'Connexion à SORA',
    });

    res.json({ token: session.token, expiresAt: session.expiresAt, user, profile });
  },

  logout(req: AuthedRequest, res: Response) {
    if (req.sessionTokenHash) {
      AuthModel.deleteSessionByHash(req.sessionTokenHash);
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
  },

  me(req: AuthedRequest, res: Response) {
    const profile = AuthModel.getAcademicProfile(req.user!.id);
    const sessions = AuthModel.listUserSessions(req.user!.id);
    res.json({ user: req.user, profile, sessions });
  },

  verifyEmail(req: AuthedRequest, res: Response) {
    const parsed = z.object({ token: z.string().trim().min(4) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Code de vérification invalide.' });

    const verified = AuthModel.verifyEmailToken(req.user!.id, parsed.data.token);
    if (!verified) return res.status(400).json({ error: 'Code de vérification incorrect.' });

    res.json({ verified: true, user: AuthModel.getUserById(req.user!.id) });
  },

  forgotPassword(req: Request, res: Response) {
    const parsed = z.object({ email: z.string().trim().email() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Adresse e-mail invalide.' });

    const user = AuthModel.findUserByEmail(parsed.data.email);
    if (!user) {
      return res.json({ message: 'Si un compte correspond à cette adresse, un code de réinitialisation a été généré.' });
    }

    const previewResetCode = AuthModel.createPasswordResetCode(user.id);
    res.json({
      message: 'Code de réinitialisation généré (valable 30 minutes).',
      previewResetCode,
    });
  },

  resetPassword(req: Request, res: Response) {
    const parsed = z
      .object({ email: z.string().trim().email(), code: z.string().trim().min(6), new_password: z.string().min(8).max(128) })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Paramètres invalides (8 caractères minimum).' });

    const user = AuthModel.findUserByEmail(parsed.data.email);
    if (!user || !AuthModel.resetPasswordWithCode(user.id, parsed.data.code, parsed.data.new_password)) {
      return res.status(400).json({ error: 'Code invalide ou expiré.' });
    }

    logActivity({
      userId: user.id,
      actorEmail: user.email,
      action: 'password_reset',
      entityType: 'user',
      entityId: user.id,
      details: 'Réinitialisation du mot de passe réussie',
    });

    res.json({ ok: true });
  },

  updateProfile(req: AuthedRequest, res: Response) {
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

    const result = AuthModel.updateProfile(req.user!.id, parsed.data);
    res.json(result);
  },

  revokeSession(req: AuthedRequest, res: Response) {
    AuthModel.revokeUserSession(Number(req.params.id), req.user!.id);
    res.json({ revoked: true });
  },
};
