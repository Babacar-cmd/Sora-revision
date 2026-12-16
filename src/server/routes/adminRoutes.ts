import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  academicProfiles,
  activityLogs,
  appSettings,
  documents,
  notes,
  payments,
  savedLinks,
  semesters,
  subjects,
  teachingUnits,
  users,
  videos,
} from '../../db/schema.ts';
import {
  requireAdmin,
  requireAuth,
  requireDbUser,
  type AuthRequest,
} from '../../middleware/auth.ts';
import {
  buildPaymentConfig,
  clampStr,
  createNotification,
  DEFAULT_INSTITUTIONS,
  getOrCreateSettings,
  logActivity,
  parsePositiveInt,
  toActivityLog,
  toDocument,
  toIso,
  toPaymentRecord,
  toPublicSettings,
} from '../helpers.ts';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireDbUser, requireAdmin);

// ---------- OVERVIEW ----------
adminRouter.get('/overview', async (_req: AuthRequest, res) => {
  try {
    const [
      userRows,
      profRows,
      payRows,
      semRows,
      unitRows,
      subRows,
      noteRows,
      docRows,
      vidRows,
      linkRows,
      logRows,
    ] = await Promise.all([
      db.select().from(users),
      db.select().from(academicProfiles),
      db.select().from(payments),
      db.select().from(semesters),
      db.select().from(teachingUnits),
      db.select().from(subjects),
      db.select().from(notes),
      db.select().from(documents),
      db.select().from(videos),
      db.select().from(savedLinks),
      db.select().from(activityLogs).orderBy(desc(activityLogs.createdAt)).limit(300),
    ]);

    const approvedPayments = payRows.filter((p) => p.status === 'approved');
    const pendingPayments = payRows.filter((p) => p.status === 'pending');
    const totalRevenue = approvedPayments.reduce((s, p) => s + p.amountFcfa, 0);
    const totalStorageBytes =
      docRows.reduce((s, d) => s + (Number(d.sizeBytes) || 0), 0) +
      vidRows.reduce((s, v) => s + (Number(v.sizeBytes) || 0), 0);

    const instCounts = new Map<string, number>();
    const levelCounts = new Map<string, number>();
    for (const p of profRows) {
      const inst = p.institutionName || 'Non renseigné';
      const lvl = p.studyLevel || 'Autre';
      instCounts.set(inst, (instCounts.get(inst) || 0) + 1);
      levelCounts.set(lvl, (levelCounts.get(lvl) || 0) + 1);
    }

    const dayCounts = new Map<string, number>();
    for (const l of logRows) {
      const day = toIso(l.createdAt).slice(0, 10);
      dayCounts.set(day, (dayCounts.get(day) || 0) + 1);
    }

    const extMap = new Map<string, { files: number; bytes: number }>();
    for (const d of docRows) {
      const ext = (d.extension || 'autre').toLowerCase();
      const prev = extMap.get(ext) || { files: 0, bytes: 0 };
      extMap.set(ext, { files: prev.files + 1, bytes: prev.bytes + (Number(d.sizeBytes) || 0) });
    }

    res.json({
      summary: {
        total_users: userRows.length,
        active_users: userRows.filter((u) => u.status === 'active').length,
        total_students: userRows.filter((u) => u.roleSlug !== 'admin').length,
        total_admins: userRows.filter((u) => u.roleSlug === 'admin').length,
        total_institutions: Math.max(DEFAULT_INSTITUTIONS.length, instCounts.size),
        total_semesters: semRows.length,
        total_units: unitRows.length,
        total_subjects: subRows.length,
        total_notes: noteRows.length,
        total_documents: docRows.length,
        total_videos: vidRows.length,
        total_links: linkRows.length,
        total_storage_bytes: totalStorageBytes,
        approved_payments: approvedPayments.length,
        pending_payments: pendingPayments.length,
        total_revenue_fcfa: totalRevenue,
      },
      byInstitution: Array.from(instCounts.entries())
        .map(([institution, students]) => ({ institution, students }))
        .sort((a, b) => b.students - a.students)
        .slice(0, 8),
      byLevel: Array.from(levelCounts.entries()).map(([level, count]) => ({ level, count })),
      activityTrend: Array.from(dayCounts.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .slice(-14)
        .map(([day, events]) => ({ day: day.slice(5), events })),
      storageByExt: Array.from(extMap.entries()).map(([ext, v]) => ({ ext, ...v })),
    });
  } catch (error) {
    console.error('GET /api/admin/overview failed:', error);
    res.status(500).json({ error: 'Impossible de charger la vue globale.' });
  }
});

// ---------- PAYMENTS (ADMIN ONLY INCLUDES DESTINATION PHONE) ----------
adminRouter.get('/payments', async (req: AuthRequest, res) => {
  try {
    const [settingsRow, payRows, userRows] = await Promise.all([
      getOrCreateSettings(),
      db.select().from(payments).orderBy(desc(payments.createdAt)).limit(300),
      db.select().from(users),
    ]);

    const userMap = new Map(userRows.map((u) => [u.id, u]));
    const statusFilter = clampStr(req.query.status, 32);
    const providerFilter = clampStr(req.query.provider, 32);
    const qStr = clampStr(req.query.q, 120).toLowerCase();

    const allPayments = payRows.map((p) => {
      const owner = userMap.get(p.userId);
      const reviewer = p.reviewedBy ? userMap.get(p.reviewedBy) : undefined;
      return toPaymentRecord(p, {
        userFirstName: owner?.firstName || '',
        userLastName: owner?.lastName || '',
        userEmail: owner?.email || '',
        reviewerEmail: reviewer?.email || null,
      });
    });

    const filtered = allPayments.filter((p) => {
      if (statusFilter && p.status !== statusFilter) return false;
      if (providerFilter && p.provider !== providerFilter) return false;
      if (qStr) {
        const hay = `${p.transaction_ref} ${p.sender_phone} ${p.payer_name} ${p.user_email} ${p.user_first_name} ${p.user_last_name}`.toLowerCase();
        if (!hay.includes(qStr)) return false;
      }
      return true;
    });

    const approved = allPayments.filter((p) => p.status === 'approved');
    res.json({
      payments: filtered,
      stats: {
        total: allPayments.length,
        pending: allPayments.filter((p) => p.status === 'pending').length,
        approved: approved.length,
        rejected: allPayments.filter((p) => p.status === 'rejected').length,
        revenue_fcfa: approved.reduce((s, p) => s + p.amount_fcfa, 0),
      },
      config: buildPaymentConfig(
        settingsRow.subscriptionAmountFcfa,
        settingsRow.merchantName,
        settingsRow.paymentPhoneNumber
      ),
    });
  } catch (error) {
    console.error('GET /api/admin/payments failed:', error);
    res.status(500).json({ error: 'Impossible de charger les paiements.' });
  }
});

adminRouter.patch('/payments/:id/review', async (req: AuthRequest, res) => {
  try {
    const paymentId = parsePositiveInt(req.params.id);
    if (!paymentId) {
      res.status(400).json({ error: 'Identifiant de paiement invalide.' });
      return;
    }

    const decision = req.body?.decision === 'approved' ? 'approved' : 'rejected';
    const adminNote = clampStr(req.body?.admin_note, 400);
    const adminUser = req.dbUser!;

    const [payRow] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1);
    if (!payRow) {
      res.status(404).json({ error: 'Paiement introuvable.' });
      return;
    }

    const [targetUser] = await db.select().from(users).where(eq(users.id, payRow.userId)).limit(1);
    const now = new Date();

    await db.transaction(async (tx) => {
      await tx
        .update(payments)
        .set({
          status: decision,
          adminNote,
          reviewedBy: adminUser.id,
          reviewedAt: now,
          updatedAt: now,
        })
        .where(eq(payments.id, paymentId));

      await tx
        .update(users)
        .set({
          paymentStatus: decision === 'approved' ? 'paid' : 'rejected',
          hasPaidAccess: decision === 'approved',
          paidAt: decision === 'approved' ? now : null,
          updatedAt: now,
        })
        .where(eq(users.id, payRow.userId));
    });

    await createNotification({
      userId: payRow.userId,
      type: 'payment',
      title: decision === 'approved' ? 'Accès SORA activé !' : 'Versement non validé',
      message:
        decision === 'approved'
          ? 'Votre paiement de 15 000 FCFA a été validé par l’administration SORA. Vous pouvez maintenant utiliser toute la plateforme.'
          : adminNote || 'Votre preuve de versement n’a pas pu être validée. Veuillez soumettre une référence valide.',
      linkUrl: decision === 'approved' ? '/setup-space' : '/activation',
    });

    await logActivity({
      userId: adminUser.id,
      actorEmail: adminUser.email,
      actorRole: 'admin',
      action: decision === 'approved' ? 'payment_approved' : 'payment_rejected',
      entityType: 'payment',
      entityId: paymentId,
      details: `${payRow.transactionRef} (${targetUser?.email || payRow.userId})`,
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('PATCH /api/admin/payments/:id/review failed:', error);
    res.status(500).json({ error: 'Validation du paiement impossible.' });
  }
});

// ---------- USERS MANAGEMENT ----------
adminRouter.get('/users', async (req: AuthRequest, res) => {
  try {
    const [userRows, profRows, docRows, vidRows, semRows, subRows] = await Promise.all([
      db.select().from(users).orderBy(desc(users.createdAt)),
      db.select().from(academicProfiles),
      db.select().from(documents),
      db.select().from(videos),
      db.select().from(semesters),
      db.select().from(subjects),
    ]);

    const qStr = clampStr(req.query.q, 120).toLowerCase();
    const instFilter = clampStr(req.query.institution, 120).toLowerCase();
    const levelFilter = clampStr(req.query.level, 80).toLowerCase();
    const specFilter = clampStr(req.query.specialty, 120).toLowerCase();

    const profMap = new Map(profRows.map((p) => [p.userId, p]));

    const result = userRows
      .map((u) => {
        const prof = profMap.get(u.id);
        const usedBytes =
          docRows.filter((d) => d.userId === u.id).reduce((s, d) => s + (Number(d.sizeBytes) || 0), 0) +
          vidRows.filter((v) => v.userId === u.id).reduce((s, v) => s + (Number(v.sizeBytes) || 0), 0);
        return {
          id: u.id,
          uid: u.uid,
          first_name: u.firstName,
          last_name: u.lastName,
          email: u.email,
          status: u.status === 'suspended' ? 'suspended' : 'active',
          payment_status: u.paymentStatus,
          role_slug: u.roleSlug === 'admin' ? 'admin' : 'student',
          role_name: u.roleName,
          institution_name: prof?.institutionName || '',
          study_level: prof?.studyLevel || '',
          field_of_study: prof?.fieldOfStudy || '',
          specialty: prof?.specialty || '',
          last_login_at: u.lastLoginAt ? toIso(u.lastLoginAt) : null,
          used_bytes: usedBytes,
          quota_bytes: (u.storageQuotaMb || 500) * 1024 * 1024,
          semesters_count: semRows.filter((s) => s.userId === u.id).length,
          subjects_count: subRows.filter((s) => s.userId === u.id).length,
        };
      })
      .filter((u) => {
        if (qStr && !`${u.first_name} ${u.last_name} ${u.email}`.toLowerCase().includes(qStr)) return false;
        if (instFilter && !u.institution_name.toLowerCase().includes(instFilter)) return false;
        if (levelFilter && !u.study_level.toLowerCase().includes(levelFilter)) return false;
        if (specFilter && !`${u.field_of_study} ${u.specialty}`.toLowerCase().includes(specFilter)) return false;
        return true;
      });

    res.json({ users: result });
  } catch (error) {
    console.error('GET /api/admin/users failed:', error);
    res.status(500).json({ error: 'Impossible de charger les utilisateurs.' });
  }
});

adminRouter.patch('/users/:id', async (req: AuthRequest, res) => {
  try {
    const targetId = parsePositiveInt(req.params.id);
    if (!targetId) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const adminUser = req.dbUser!;
    const [target] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
    if (!target) {
      res.status(404).json({ error: 'Utilisateur introuvable.' });
      return;
    }

    const body = req.body || {};
    if (target.id === adminUser.id && body.status === 'suspended') {
      res.status(400).json({ error: 'Impossible de suspendre votre propre compte administrateur.' });
      return;
    }
    if (target.id === adminUser.id && body.role_slug === 'student') {
      res.status(400).json({ error: 'Impossible de retirer vos propres droits administrateur.' });
      return;
    }

    const now = new Date();
    const patch: Partial<typeof users.$inferInsert> = { updatedAt: now };
    if (body.status === 'active' || body.status === 'suspended') {
      patch.status = body.status;
    }
    if (body.role_slug === 'admin' || body.role_slug === 'student') {
      patch.roleSlug = body.role_slug;
      patch.roleName = body.role_slug === 'admin' ? 'Administrateur' : 'Étudiant';
      if (body.role_slug === 'admin') {
        patch.paymentStatus = 'exempt';
        patch.hasPaidAccess = true;
        patch.paidAt = now;
      }
    }
    if (
      typeof body.payment_status === 'string' &&
      ['unpaid', 'pending', 'paid', 'rejected', 'exempt'].includes(body.payment_status)
    ) {
      patch.paymentStatus = body.payment_status;
      const paid = body.payment_status === 'paid' || body.payment_status === 'exempt';
      patch.hasPaidAccess = paid;
      patch.paidAt = paid ? now : null;
    }
    if (typeof body.quota_mb === 'number' && body.quota_mb >= 50) {
      patch.storageQuotaMb = Math.min(50000, Math.floor(body.quota_mb));
    }

    await db.update(users).set(patch).where(eq(users.id, target.id));

    await logActivity({
      userId: adminUser.id,
      actorEmail: adminUser.email,
      actorRole: 'admin',
      action: 'admin_user_updated',
      entityType: 'user',
      entityId: target.id,
      details: target.email,
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('PATCH /api/admin/users/:id failed:', error);
    res.status(500).json({ error: 'Mise à jour de l’utilisateur impossible.' });
  }
});

adminRouter.delete('/users/:id', async (req: AuthRequest, res) => {
  try {
    const targetId = parsePositiveInt(req.params.id);
    if (!targetId) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const adminUser = req.dbUser!;
    if (targetId === adminUser.id) {
      res.status(400).json({ error: 'Impossible de supprimer votre propre compte administrateur.' });
      return;
    }
    const [deleted] = await db.delete(users).where(eq(users.id, targetId)).returning();
    if (!deleted) {
      res.status(404).json({ error: 'Utilisateur introuvable.' });
      return;
    }
    await logActivity({
      userId: adminUser.id,
      actorEmail: adminUser.email,
      actorRole: 'admin',
      action: 'admin_user_deleted',
      entityType: 'user',
      entityId: deleted.id,
      details: deleted.email,
    });
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/admin/users/:id failed:', error);
    res.status(500).json({ error: 'Suppression impossible.' });
  }
});

// ---------- ACADEMICS SUPERVISION ----------
adminRouter.get('/academics', async (_req: AuthRequest, res) => {
  try {
    const [profRows, semRows, unitRows, userRows] = await Promise.all([
      db.select().from(academicProfiles),
      db.select().from(semesters),
      db.select().from(teachingUnits),
      db.select().from(users),
    ]);

    const userEmails = new Map(userRows.map((u) => [u.id, u.email]));
    const instCounts = new Map<string, { name: string; country: string; city: string; student_count: number }>();
    for (const def of DEFAULT_INSTITUTIONS) {
      instCounts.set(def.name, { name: def.name, country: def.country, city: def.city, student_count: 0 });
    }
    const fieldCounts = new Map<string, number>();

    for (const p of profRows) {
      const name = (p.institutionName || '').trim();
      if (name) {
        const cur = instCounts.get(name) || { name, country: p.country || '', city: '', student_count: 0 };
        cur.student_count += 1;
        instCounts.set(name, cur);
      }
      const f = (p.fieldOfStudy || '').trim();
      if (f) fieldCounts.set(f, (fieldCounts.get(f) || 0) + 1);
    }

    const semWithUe = new Set(unitRows.map((u) => u.semesterId));
    const anomalies = semRows
      .filter((s) => !semWithUe.has(s.id))
      .slice(0, 20)
      .map((s) => ({
        type: 'empty_semester',
        entity_id: s.id,
        label: s.name || 'Semestre',
        owner_email: userEmails.get(s.userId) || '—',
        created_at: toIso(s.createdAt),
      }));

    res.json({
      institutions: Array.from(instCounts.values())
        .map((v, idx) => ({ id: idx + 1, ...v }))
        .sort((a, b) => b.student_count - a.student_count || a.name.localeCompare(b.name)),
      fields: Array.from(fieldCounts.entries()).map(([field, students]) => ({ field, students })),
      anomalies,
    });
  } catch (error) {
    console.error('GET /api/admin/academics failed:', error);
    res.status(500).json({ error: 'Impossible de charger la supervision académique.' });
  }
});

// ---------- STORAGE SUPERVISION ----------
adminRouter.get('/storage', async (_req: AuthRequest, res) => {
  try {
    const [docRows, userRows] = await Promise.all([db.select().from(documents), db.select().from(users)]);
    const userMap = new Map(userRows.map((u) => [u.id, u]));

    const files = docRows
      .map((d) => {
        const item = toDocument(d);
        const owner = userMap.get(d.userId);
        return {
          id: item.id,
          display_name: item.display_name,
          extension: item.extension,
          size_bytes: item.size_bytes,
          is_flagged: item.is_flagged,
          flag_reason: item.is_flagged === 1 ? 'Vérification requise' : '',
          created_at: item.created_at,
          owner_email: owner?.email || '—',
        };
      })
      .sort((a, b) => b.size_bytes - a.size_bytes);

    const topConsumers = userRows
      .map((u) => {
        const used = docRows
          .filter((d) => d.userId === u.id)
          .reduce((s, d) => s + (Number(d.sizeBytes) || 0), 0);
        return {
          id: u.id,
          first_name: u.firstName,
          last_name: u.lastName,
          email: u.email,
          used_bytes: used,
          quota_bytes: (u.storageQuotaMb || 500) * 1024 * 1024,
        };
      })
      .sort((a, b) => b.used_bytes - a.used_bytes)
      .slice(0, 10);

    res.json({ files, topConsumers });
  } catch (error) {
    console.error('GET /api/admin/storage failed:', error);
    res.status(500).json({ error: 'Impossible de charger le stockage.' });
  }
});

adminRouter.patch('/storage/documents/:id/flag', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    await db
      .update(documents)
      .set({ isFlagged: req.body?.is_flagged ? 1 : 0, updatedAt: new Date() })
      .where(eq(documents.id, id));
    res.json({ ok: true });
  } catch (error) {
    console.error('PATCH /api/admin/storage/documents/:id/flag failed:', error);
    res.status(500).json({ error: 'Mise à jour impossible.' });
  }
});

// ---------- SETTINGS ----------
adminRouter.get('/settings', async (_req: AuthRequest, res) => {
  try {
    const settingsRow = await getOrCreateSettings();
    res.json({
      ...toPublicSettings(settingsRow),
      payment_phone_number: settingsRow.paymentPhoneNumber,
    });
  } catch (error) {
    console.error('GET /api/admin/settings failed:', error);
    res.status(500).json({ error: 'Impossible de charger les paramètres.' });
  }
});

adminRouter.patch('/settings', async (req: AuthRequest, res) => {
  try {
    const cur = await getOrCreateSettings();
    const body = req.body || {};

    await db
      .update(appSettings)
      .set({
        appName: clampStr(body.app_name || cur.appName || 'SORA', 80) || 'SORA',
        slogan: clampStr(body.slogan ?? cur.slogan, 200),
        primaryColor: clampStr(body.primary_color || cur.primaryColor, 20),
        accentColor: clampStr(body.accent_color || cur.accentColor, 20),
        maxFileSizeMb: Math.max(1, Math.min(200, Number(body.max_file_size_mb ?? cur.maxFileSizeMb))),
        allowedExtensions: clampStr(body.allowed_extensions ?? cur.allowedExtensions, 300),
        defaultQuotaMb: Math.max(50, Math.min(50000, Number(body.default_quota_mb ?? cur.defaultQuotaMb))),
        maintenanceMode: body.maintenance_mode ? 1 : 0,
        generalAnnouncement: clampStr(body.general_announcement ?? '', 500),
        termsOfService: clampStr(body.terms_of_service ?? cur.termsOfService, 4000),
        subscriptionAmountFcfa: Math.max(
          0,
          Math.min(5000000, Number(body.subscription_amount_fcfa ?? cur.subscriptionAmountFcfa))
        ),
        paymentPhoneNumber: clampStr(body.payment_phone_number || cur.paymentPhoneNumber, 40),
        updatedAt: new Date(),
      })
      .where(eq(appSettings.id, 1));

    await logActivity({
      userId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      actorRole: 'admin',
      action: 'settings_updated',
      entityType: 'settings',
      entityId: 1,
      details: 'Paramètres globaux mis à jour',
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('PATCH /api/admin/settings failed:', error);
    res.status(500).json({ error: 'Mise à jour des paramètres impossible.' });
  }
});

// ---------- BROADCAST ----------
adminRouter.post('/broadcast', async (req: AuthRequest, res) => {
  try {
    const title = clampStr(req.body?.title, 160);
    const message = clampStr(req.body?.message, 600);
    if (!title || !message) {
      res.status(400).json({ error: 'Titre et message requis.' });
      return;
    }

    const activeUsers = await db.select({ id: users.id }).from(users).where(eq(users.status, 'active'));
    for (const u of activeUsers) {
      await createNotification({
        userId: u.id,
        type: 'admin',
        title,
        message,
        linkUrl: '/app/notifications',
      });
    }

    await logActivity({
      userId: req.dbUser!.id,
      actorEmail: req.dbUser!.email,
      actorRole: 'admin',
      action: 'broadcast_sent',
      entityType: 'notification',
      entityId: activeUsers.length,
      details: title,
    });

    res.json({ sent: activeUsers.length });
  } catch (error) {
    console.error('POST /api/admin/broadcast failed:', error);
    res.status(500).json({ error: 'Envoi de la diffusion impossible.' });
  }
});

// ---------- ACTIVITY LOGS ----------
adminRouter.get('/logs', async (req: AuthRequest, res) => {
  try {
    const actionFilter = clampStr(req.query.action, 80).toLowerCase();
    const limitNum = Math.min(200, Math.max(10, Number(req.query.limit || 120)));

    const rows = await db
      .select()
      .from(activityLogs)
      .orderBy(desc(activityLogs.createdAt))
      .limit(limitNum);

    const filtered = rows
      .map(toActivityLog)
      .filter((l) => !actionFilter || l.action.toLowerCase().includes(actionFilter));

    res.json(filtered);
  } catch (error) {
    console.error('GET /api/admin/logs failed:', error);
    res.status(500).json({ error: 'Impossible de charger le journal d’activité.' });
  }
});
