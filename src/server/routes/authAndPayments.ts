import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  academicProfiles,
  payments,
  users,
} from '../../db/schema.ts';
import {
  requireAuth,
  requireDbUser,
  requirePaidOrAdmin,
  type AuthRequest,
} from '../../middleware/auth.ts';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  buildPaymentConfig,
  clampStr,
  createNotification,
  DEFAULT_INSTITUTIONS,
  DEFAULT_NOTIFICATION_PREFS,
  getOrCreateSettings,
  logActivity,
  splitDisplayName,
  toAcademicProfile,
  toAuthUser,
  toPaymentRecord,
  toPublicSettings,
} from '../helpers.ts';
import type { PaymentProvider } from '../../models/sora.ts';

export const authAndPaymentsRouter = Router();

// ---------- PUBLIC CONFIG (NO PRIVATE PHONE EXPOSED) ----------
authAndPaymentsRouter.get('/public/config', async (_req, res) => {
  try {
    const [settingsRow, existingAdmins] = await Promise.all([
      getOrCreateSettings(),
      db.select({ id: users.id }).from(users).where(eq(users.roleSlug, 'admin')).limit(1),
    ]);
    const hasAdminAccount = existingAdmins.length > 0;
    res.json({
      settings: toPublicSettings(settingsRow),
      institutions: DEFAULT_INSTITUTIONS,
      hasAdminAccount,
      requiresAdminSetup: !hasAdminAccount,
      adminBootstrapAvailable: !hasAdminAccount,
      adminPasscodeConfigured: false,
    });
  } catch (error) {
    console.error('GET /api/public/config failed:', error);
    const hasDbEnv = Boolean(
      process.env['DATABASE_URL'] || process.env['POSTGRES_URL'] || process.env['SQL_HOST']
    );
    res.status(hasDbEnv ? 500 : 503).json({
      error: hasDbEnv
        ? 'Impossible de charger la configuration SORA.'
        : 'Base de données PostgreSQL non configurée sur cet hébergement (ajoutez la variable DATABASE_URL).',
    });
  }
});

// ---------- ONE-TIME ADMIN BOOTSTRAP INSTALLATION ----------
authAndPaymentsRouter.post('/auth/install-admin', requireAuth, async (req: AuthRequest, res) => {
  try {
    const decoded = req.user!;
    const email = (decoded.email || '').toLowerCase();
    if (!email || decoded.email_verified === false) {
      res.status(403).json({ error: 'Votre adresse e-mail Google doit être vérifiée.' });
      return;
    }

    const existingAdmins = await db
      .select({ id: users.id, uid: users.uid })
      .from(users)
      .where(eq(users.roleSlug, 'admin'))
      .limit(1);

    if (existingAdmins.length > 0 && existingAdmins[0].uid !== decoded.uid) {
      res.status(409).json({ error: 'Un compte administrateur est déjà installé sur cette plateforme.' });
      return;
    }

    if (email !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
      res.status(403).json({
        error: `Seul le compte administrateur autorisé (${BOOTSTRAP_ADMIN_EMAIL}) peut initialiser la plateforme SORA.`,
      });
      return;
    }

    const names = splitDisplayName(decoded.name, 'Administrateur', 'SORA');
    const firstName = clampStr(req.body?.firstName || names.firstName, 80) || 'Administrateur';
    const lastName = clampStr(req.body?.lastName || names.lastName, 80) || 'SORA';
    const now = new Date();

    await getOrCreateSettings();

    const [adminRow] = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        roleSlug: 'admin',
        roleName: 'Administrateur',
        firstName,
        lastName,
        email,
        emailVerifiedAt: now,
        status: 'active',
        paymentStatus: 'exempt',
        paidAt: now,
        hasPaidAccess: true,
        storageQuotaMb: 2048,
        lastLoginAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          roleSlug: 'admin',
          roleName: 'Administrateur',
          firstName,
          lastName,
          email,
          emailVerifiedAt: now,
          status: 'active',
          paymentStatus: 'exempt',
          paidAt: now,
          hasPaidAccess: true,
          lastLoginAt: now,
          updatedAt: now,
        },
      })
      .returning();

    const [profileRow] = await db
      .select()
      .from(academicProfiles)
      .where(eq(academicProfiles.userId, adminRow.id))
      .limit(1);

    await logActivity({
      userId: adminRow.id,
      actorEmail: adminRow.email,
      actorRole: 'admin',
      action: 'admin_installed',
      entityType: 'user',
      entityId: adminRow.id,
      details: 'Installation initiale de l’administrateur SORA (Cloud SQL)',
    });

    res.json({
      user: toAuthUser(adminRow),
      profile: profileRow ? toAcademicProfile(profileRow) : null,
    });
  } catch (error) {
    console.error('POST /api/auth/install-admin failed:', error);
    res.status(500).json({ error: 'Installation du compte administrateur impossible.' });
  }
});

// ---------- GOOGLE SIGN-IN / REGISTRATION (ATOMIC UPSERT) ----------
authAndPaymentsRouter.post('/auth/google', requireAuth, async (req: AuthRequest, res) => {
  try {
    const decoded = req.user!;
    const email = (decoded.email || '').toLowerCase();
    if (!email || decoded.email_verified === false) {
      res.status(403).json({ error: 'Votre compte Google doit posséder une adresse e-mail vérifiée.' });
      return;
    }

    const existingAdmins = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.roleSlug, 'admin'))
      .limit(1);

    if (existingAdmins.length === 0) {
      res.status(409).json({
        error: 'Le compte administrateur doit être installé avant toute connexion.',
        code: 'ADMIN_SETUP_REQUIRED',
      });
      return;
    }

    const [existing] = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
    const now = new Date();
    let userRow: typeof users.$inferSelect;
    let isNew = false;

    if (existing) {
      if (existing.status === 'suspended') {
        res.status(403).json({ error: 'Votre compte est temporairement suspendu. Contactez l’administrateur SORA.' });
        return;
      }
      const [updated] = await db
        .update(users)
        .set({ email, lastLoginAt: now, updatedAt: now })
        .where(eq(users.id, existing.id))
        .returning();
      userRow = updated;
    } else {
      isNew = true;
      const isBootstrapAdmin = email === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
      const names = splitDisplayName(decoded.name);
      const settingsRow = await getOrCreateSettings();

      const [inserted] = await db
        .insert(users)
        .values({
          uid: decoded.uid,
          roleSlug: isBootstrapAdmin ? 'admin' : 'student',
          roleName: isBootstrapAdmin ? 'Administrateur' : 'Étudiant',
          firstName: names.firstName,
          lastName: names.lastName,
          email,
          emailVerifiedAt: now,
          status: 'active',
          paymentStatus: isBootstrapAdmin ? 'exempt' : 'unpaid',
          paidAt: isBootstrapAdmin ? now : null,
          hasPaidAccess: isBootstrapAdmin,
          storageQuotaMb: isBootstrapAdmin ? 2048 : settingsRow.defaultQuotaMb,
          lastLoginAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { email, lastLoginAt: now, updatedAt: now },
        })
        .returning();

      userRow = inserted;

      await createNotification({
        userId: userRow.id,
        type: 'welcome',
        title: 'Bienvenue sur SORA',
        message: isBootstrapAdmin
          ? 'Votre console Administrateur est prête.'
          : 'Finalisez votre règlement de 15 000 FCFA via Wave ou Orange Money pour débloquer toutes les fonctionnalités.',
        linkUrl: isBootstrapAdmin ? '/admin' : '/activation',
      });

      await logActivity({
        userId: userRow.id,
        actorEmail: userRow.email,
        actorRole: userRow.roleSlug,
        action: 'user_registered',
        entityType: 'user',
        entityId: userRow.id,
        details: `Compte créé via Google (${email})`,
      });
    }

    const [profileRow] = await db
      .select()
      .from(academicProfiles)
      .where(eq(academicProfiles.userId, userRow.id))
      .limit(1);

    res.json({
      user: toAuthUser(userRow),
      profile: profileRow ? toAcademicProfile(profileRow) : null,
      isNew,
    });
  } catch (error) {
    console.error('POST /api/auth/google failed:', error);
    res.status(500).json({ error: 'Connexion impossible pour le moment.' });
  }
});

// ---------- CURRENT SESSION ----------
authAndPaymentsRouter.get('/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [userRow] = await db
      .select()
      .from(users)
      .where(eq(users.uid, req.user!.uid))
      .limit(1);

    if (!userRow) {
      res.status(404).json({ error: 'Compte SORA non initialisé.' });
      return;
    }
    if (userRow.status === 'suspended') {
      res.status(403).json({ error: 'Votre compte est temporairement suspendu. Contactez l’administrateur SORA.' });
      return;
    }

    const [profileRow] = await db
      .select()
      .from(academicProfiles)
      .where(eq(academicProfiles.userId, userRow.id))
      .limit(1);

    res.json({
      user: toAuthUser(userRow),
      profile: profileRow ? toAcademicProfile(profileRow) : null,
    });
  } catch (error) {
    console.error('GET /api/auth/me failed:', error);
    res.status(500).json({ error: 'Impossible de charger votre session.' });
  }
});

authAndPaymentsRouter.post('/auth/logout', (_req, res) => {
  res.json({ ok: true });
});

// ---------- SETUP ACADEMIC SPACE ----------
authAndPaymentsRouter.post(
  '/auth/setup-space',
  requireAuth,
  requireDbUser,
  requirePaidOrAdmin,
  async (req: AuthRequest, res) => {
    try {
      const dbUser = req.dbUser!;
      const body = req.body || {};

      const institutionName = clampStr(body.institution_name, 160);
      const country = clampStr(body.country || 'Sénégal', 80);
      const studyLevel = clampStr(body.study_level, 80);
      const fieldOfStudy = clampStr(body.field_of_study, 120);
      const specialty = clampStr(body.specialty, 120);
      const academicYear = clampStr(body.academic_year || '2026-2027', 32);

      if (institutionName.length < 2 || fieldOfStudy.length < 2) {
        res.status(400).json({ error: 'Veuillez renseigner votre établissement et votre filière.' });
        return;
      }

      const now = new Date();
      const [profileRow] = await db
        .insert(academicProfiles)
        .values({
          userId: dbUser.id,
          institutionName,
          country,
          studyLevel,
          fieldOfStudy,
          specialty,
          currentAcademicYear: academicYear,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: academicProfiles.userId,
          set: {
            institutionName,
            country,
            studyLevel,
            fieldOfStudy,
            specialty,
            currentAcademicYear: academicYear,
            updatedAt: now,
          },
        })
        .returning();

      await logActivity({
        userId: dbUser.id,
        actorEmail: dbUser.email,
        actorRole: dbUser.roleSlug,
        action: 'space_created',
        entityType: 'academic_profile',
        entityId: profileRow.id,
        details: `${institutionName} · ${fieldOfStudy}`,
      });

      res.json({
        user: toAuthUser(dbUser),
        profile: toAcademicProfile(profileRow),
      });
    } catch (error) {
      console.error('POST /api/auth/setup-space failed:', error);
      res.status(500).json({ error: 'Création de l’espace académique impossible.' });
    }
  }
);

// ---------- UPDATE PROFILE & PREFERENCES ----------
authAndPaymentsRouter.patch('/auth/profile', requireAuth, requireDbUser, async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const body = req.body || {};
    const now = new Date();

    const userPatch: Partial<typeof users.$inferInsert> = { updatedAt: now };
    if (typeof body.first_name === 'string' && body.first_name.trim()) {
      userPatch.firstName = clampStr(body.first_name, 80);
    }
    if (typeof body.last_name === 'string' && body.last_name.trim()) {
      userPatch.lastName = clampStr(body.last_name, 80);
    }
    if (body.theme_mode === 'light' || body.theme_mode === 'dark' || body.theme_mode === 'system') {
      userPatch.themeMode = body.theme_mode;
    }
    if (typeof body.theme_accent === 'string' && body.theme_accent.trim()) {
      userPatch.themeAccent = clampStr(body.theme_accent, 40);
    }
    if (body.notification_prefs && typeof body.notification_prefs === 'object') {
      const rawPrefs = body.notification_prefs as Record<string, unknown>;
      const cleanPrefs: Record<string, boolean> = {
        ...DEFAULT_NOTIFICATION_PREFS,
        ...(dbUser.notificationPrefs || {}),
      };
      for (const k of ['semesters', 'subjects', 'notes', 'documents', 'videos', 'admin', 'reminders']) {
        if (typeof rawPrefs[k] === 'boolean') cleanPrefs[k] = rawPrefs[k] as boolean;
      }
      userPatch.notificationPrefs = cleanPrefs;
    }

    let updatedUser = dbUser;
    if (Object.keys(userPatch).length > 1) {
      const [row] = await db
        .update(users)
        .set(userPatch)
        .where(eq(users.id, dbUser.id))
        .returning();
      if (row) updatedUser = row;
    }

    const profPatch: Partial<typeof academicProfiles.$inferInsert> = {};
    if (typeof body.institution_name === 'string' && body.institution_name.trim().length >= 2) {
      profPatch.institutionName = clampStr(body.institution_name, 160);
    }
    if (typeof body.country === 'string' && body.country.trim().length >= 2) {
      profPatch.country = clampStr(body.country, 80);
    }
    if (typeof body.study_level === 'string' && body.study_level.trim().length >= 2) {
      profPatch.studyLevel = clampStr(body.study_level, 80);
    }
    if (typeof body.field_of_study === 'string' && body.field_of_study.trim().length >= 2) {
      profPatch.fieldOfStudy = clampStr(body.field_of_study, 120);
    }
    if (typeof body.specialty === 'string') {
      profPatch.specialty = clampStr(body.specialty, 120);
    }
    if (typeof body.current_academic_year === 'string' && body.current_academic_year.trim().length >= 4) {
      profPatch.currentAcademicYear = clampStr(body.current_academic_year, 32);
    }
    if (typeof body.bio === 'string') {
      profPatch.bio = clampStr(body.bio, 600);
    }

    if (Object.keys(profPatch).length > 0) {
      profPatch.updatedAt = now;
      await db
        .update(academicProfiles)
        .set(profPatch)
        .where(eq(academicProfiles.userId, dbUser.id));
    }

    const [profileRow] = await db
      .select()
      .from(academicProfiles)
      .where(eq(academicProfiles.userId, dbUser.id))
      .limit(1);

    res.json({
      user: toAuthUser(updatedUser),
      profile: profileRow ? toAcademicProfile(profileRow) : null,
    });
  } catch (error) {
    console.error('PATCH /api/auth/profile failed:', error);
    res.status(500).json({ error: 'Mise à jour du profil impossible.' });
  }
});

// ---------- STUDENT PAYMENTS (NEVER EXPOSES DESTINATION PHONE) ----------
authAndPaymentsRouter.get('/payments/me', requireAuth, requireDbUser, async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const [settingsRow, payRows] = await Promise.all([
      getOrCreateSettings(),
      db
        .select()
        .from(payments)
        .where(eq(payments.userId, dbUser.id))
        .orderBy(desc(payments.createdAt))
        .limit(30),
    ]);

    res.json({
      user: toAuthUser(dbUser),
      config: buildPaymentConfig(settingsRow.subscriptionAmountFcfa, settingsRow.merchantName),
      payments: payRows.map((p) =>
        toPaymentRecord(p, {
          userFirstName: dbUser.firstName,
          userLastName: dbUser.lastName,
          userEmail: dbUser.email,
        })
      ),
    });
  } catch (error) {
    console.error('GET /api/payments/me failed:', error);
    res.status(500).json({ error: 'Impossible de charger vos paiements.' });
  }
});

authAndPaymentsRouter.post('/payments/submit', requireAuth, requireDbUser, async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    if (dbUser.roleSlug === 'admin' || dbUser.hasPaidAccess) {
      res.status(400).json({ error: 'Votre accès SORA est déjà actif.' });
      return;
    }

    const body = req.body || {};
    const provider: PaymentProvider = body.provider === 'orange_money' ? 'orange_money' : 'wave';
    const senderPhone = clampStr(body.sender_phone, 32);
    const payerName = clampStr(body.payer_name || `${dbUser.firstName} ${dbUser.lastName}`, 160);
    const transactionRef = clampStr(body.transaction_ref, 80).toUpperCase();

    if (senderPhone.length < 6) {
      res.status(400).json({ error: 'Numéro de téléphone invalide.' });
      return;
    }
    if (transactionRef.length < 4) {
      res.status(400).json({ error: 'Référence de transaction invalide.' });
      return;
    }

    const settingsRow = await getOrCreateSettings();
    const now = new Date();

    const { insertedPayment, updatedUser } = await db.transaction(async (tx) => {
      const [payRow] = await tx
        .insert(payments)
        .values({
          userId: dbUser.id,
          provider,
          amountFcfa: settingsRow.subscriptionAmountFcfa,
          senderPhone,
          payerName,
          transactionRef,
          status: 'pending',
          adminNote: '',
        })
        .returning();

      const [uRow] = await tx
        .update(users)
        .set({ paymentStatus: 'pending', updatedAt: now })
        .where(eq(users.id, dbUser.id))
        .returning();

      return { insertedPayment: payRow, updatedUser: uRow };
    });

    await logActivity({
      userId: dbUser.id,
      actorEmail: dbUser.email,
      actorRole: dbUser.roleSlug,
      action: 'payment_submitted',
      entityType: 'payment',
      entityId: insertedPayment.id,
      details: `${provider} · ${transactionRef}`,
    });

    const payRows = await db
      .select()
      .from(payments)
      .where(eq(payments.userId, dbUser.id))
      .orderBy(desc(payments.createdAt))
      .limit(30);

    res.json({
      payment: toPaymentRecord(insertedPayment, {
        userFirstName: dbUser.firstName,
        userLastName: dbUser.lastName,
        userEmail: dbUser.email,
      }),
      user: toAuthUser(updatedUser),
      payments: payRows.map((p) =>
        toPaymentRecord(p, {
          userFirstName: dbUser.firstName,
          userLastName: dbUser.lastName,
          userEmail: dbUser.email,
        })
      ),
    });
  } catch (error) {
    console.error('POST /api/payments/submit failed:', error);
    res.status(500).json({ error: 'Soumission du paiement impossible.' });
  }
});
