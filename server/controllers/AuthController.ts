import type { Request, Response } from 'express';
import { z } from 'zod';
import { AuthModel } from '../models/AuthModel.ts';
import { logActivity } from '../models/database.ts';
import { parsePositiveIntId, type AuthedRequest } from '../middlewares/authMiddleware.ts';

const passwordSchema = z
  .string()
  .min(8, 'Le mot de passe doit contenir au moins 8 caractères.')
  .max(128, 'Le mot de passe est trop long.')
  .refine((val) => val.trim().length >= 8, 'Le mot de passe ne peut pas être composé uniquement d’espaces.');

const registerSchema = z.object({
  first_name: z.string().trim().min(2).max(80),
  last_name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(160),
  password: passwordSchema,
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
      requiresAdminSetup: adminCount === 0,
    });
  },

  register(req: Request, res: Response) {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: 'Veuillez vérifier tous les champs du formulaire (mot de passe de 8 caractères minimum).' });
    }

    const data = parsed.data;
    const envPasscode = (process.env.SORA_ADMIN_PASSCODE || '').trim();

    const created = AuthModel.createUserAccountAtomic({
      firstName: data.first_name,
      lastName: data.last_name,
      email: data.email,
      password: data.password,
      requestAdmin: data.as_admin,
      adminPasscode: data.admin_passcode,
      envPasscode,
    });

    if (!created.ok) {
      return res.status(created.status).json({ error: created.error });
    }

    const { userId, roleSlug, verificationToken } = created;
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
    if (AuthModel.countAdmins() === 0) {
      return res.status(409).json({
        code: 'ADMIN_SETUP_REQUIRED',
        error: 'Le compte Administrateur doit d’abord être installé avant toute connexion à SORA.',
      });
    }

    const parsed = z.object({ email: z.string().trim().email().max(160), password: z.string().min(1).max(128) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Identifiants invalides.' });

    const row = AuthModel.findUserByEmail(parsed.data.email);
    if (!row) {
      AuthModel.performDummyPasswordWork(parsed.data.password);
      return res.status(401).json({ error: 'Adresse e-mail ou mot de passe incorrect.' });
    }

    if (!AuthModel.verifyPassword(parsed.data.password, row.password_hash, row.password_salt)) {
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
    const parsed = z.object({ token: z.string().trim().min(4).max(128) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Code de vérification invalide.' });

    const verified = AuthModel.verifyEmailToken(req.user!.id, parsed.data.token);
    if (!verified) return res.status(400).json({ error: 'Code de vérification incorrect.' });

    res.json({ verified: true, user: AuthModel.getUserById(req.user!.id) });
  },

  forgotPassword(req: Request, res: Response) {
    if (AuthModel.countAdmins() === 0) {
      return res.status(409).json({
        code: 'ADMIN_SETUP_REQUIRED',
        error: 'Le compte Administrateur doit d’abord être installé avant d’utiliser SORA.',
      });
    }

    const parsed = z.object({ email: z.string().trim().email().max(160) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Adresse e-mail invalide.' });

    const user = AuthModel.findUserByEmail(parsed.data.email);
    if (user && user.status === 'active') {
      // Generate & hash reset token server-side ONLY; never leak the raw reset code in HTTP responses
      AuthModel.createPasswordResetCode(user.id);
      logActivity({
        userId: user.id,
        actorEmail: user.email,
        action: 'password_reset_request',
        entityType: 'user',
        entityId: user.id,
        details: 'Demande de réinitialisation de mot de passe enregistrée',
      });
    }

    // Uniform neutral response prevents both account takeover and email enumeration
    res.json({
      message:
        'Si un compte actif correspond à cette adresse, une demande de réinitialisation a été enregistrée. Utilisez le code transmis par votre canal sécurisé ou contactez l’administration SORA.',
    });
  },

  resetPassword(req: Request, res: Response) {
    if (AuthModel.countAdmins() === 0) {
      return res.status(409).json({
        code: 'ADMIN_SETUP_REQUIRED',
        error: 'Le compte Administrateur doit d’abord être installé avant d’utiliser SORA.',
      });
    }

    const parsed = z
      .object({
        email: z.string().trim().email().max(160),
        code: z.string().trim().min(6).max(64),
        new_password: passwordSchema,
      })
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

  changePassword(req: AuthedRequest, res: Response) {
    const parsed = z
      .object({
        current_password: z.string().min(1).max(128),
        new_password: passwordSchema,
      })
      .safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Veuillez fournir votre mot de passe actuel et un nouveau mot de passe (8 caractères min.).' });
    }
    if (parsed.data.current_password === parsed.data.new_password) {
      return res.status(400).json({ error: 'Le nouveau mot de passe doit être différent de l’actuel.' });
    }

    const ok = AuthModel.changePassword(
      req.user!.id,
      parsed.data.current_password,
      parsed.data.new_password,
      req.sessionTokenHash
    );
    if (!ok) {
      return res.status(401).json({ error: 'Mot de passe actuel incorrect.' });
    }

    logActivity({
      userId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'password_change',
      entityType: 'user',
      entityId: req.user!.id,
      details: 'Changement de mot de passe (autres sessions révoquées)',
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
    const sessionId = parsePositiveIntId(req.params.id);
    if (!sessionId) return res.status(400).json({ error: 'Identifiant de session invalide.' });
    AuthModel.revokeUserSession(sessionId, req.user!.id);
    res.json({ revoked: true });
  },
};
