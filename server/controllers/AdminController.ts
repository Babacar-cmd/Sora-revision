import fs from 'node:fs';
import path from 'node:path';
import type { Response } from 'express';
import { z } from 'zod';
import { AdminModel } from '../models/AdminModel.ts';
import { createNotification, logActivity, UPLOADS_DIR } from '../models/database.ts';
import type { AuthedRequest } from '../middlewares/authMiddleware.ts';

export const AdminController = {
  getOverview(_req: AuthedRequest, res: Response) {
    res.json(AdminModel.getOverview());
  },

  listUsers(req: AuthedRequest, res: Response) {
    res.json(
      AdminModel.listUsers({
        q: String(req.query.q || '').trim(),
        institution: String(req.query.institution || '').trim(),
        level: String(req.query.level || '').trim(),
        specialty: String(req.query.specialty || '').trim(),
      })
    );
  },

  updateUser(req: AuthedRequest, res: Response) {
    const targetId = Number(req.params.id);
    const parsed = z
      .object({
        status: z.enum(['active', 'suspended']).optional(),
        role_slug: z.enum(['student', 'admin']).optional(),
        payment_status: z.enum(['paid', 'unpaid']).optional(),
        quota_mb: z.coerce.number().int().min(10).max(50000).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Paramètres invalides.' });

    const target = AdminModel.findTargetUser(targetId);
    if (!target) return res.status(404).json({ error: 'Utilisateur introuvable.' });

    if (targetId === req.user!.id && parsed.data.status === 'suspended') {
      return res.status(400).json({ error: 'Vous ne pouvez pas suspendre votre propre compte administrateur.' });
    }
    if (targetId === req.user!.id && parsed.data.role_slug && parsed.data.role_slug !== 'admin') {
      return res.status(400).json({ error: 'Impossible de retirer votre propre rôle administrateur.' });
    }

    if (parsed.data.status) {
      AdminModel.updateUserStatus(targetId, parsed.data.status);
      logActivity({
        userId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: 'admin',
        action: parsed.data.status === 'suspended' ? 'suspend' : 'reactivate',
        entityType: 'user',
        entityId: targetId,
        details: `Compte ${target.email} passé à ${parsed.data.status}`,
      });
    }

    if (parsed.data.role_slug && AdminModel.updateUserRole(targetId, parsed.data.role_slug)) {
      logActivity({
        userId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: 'admin',
        action: 'role_change',
        entityType: 'user',
        entityId: targetId,
        details: `Rôle de ${target.email} modifié vers ${parsed.data.role_slug}`,
      });
    }

    if (parsed.data.payment_status) {
      AdminModel.updateUserPaymentStatus(targetId, parsed.data.payment_status);
      logActivity({
        userId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: 'admin',
        action: parsed.data.payment_status === 'paid' ? 'payment_approve' : 'payment_revoke',
        entityType: 'user',
        entityId: targetId,
        details: `Accès paiement de ${target.email} défini à ${parsed.data.payment_status}`,
      });
      if (parsed.data.payment_status === 'paid') {
        createNotification({
          userId: targetId,
          type: 'admin',
          title: 'Accès SORA activé !',
          message: 'Un administrateur a activé votre accès complet à toutes les fonctionnalités de SORA.',
          linkUrl: '/app',
        });
      }
    }

    if (parsed.data.quota_mb !== undefined) {
      AdminModel.updateUserQuota(targetId, parsed.data.quota_mb);
      logActivity({
        userId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: 'admin',
        action: 'quota_update',
        entityType: 'storage_quota',
        entityId: targetId,
        details: `Quota de ${target.email} défini à ${parsed.data.quota_mb} Mo`,
      });
    }

    res.json({ updated: true });
  },

  deleteUser(req: AuthedRequest, res: Response) {
    const targetId = Number(req.params.id);
    if (targetId === req.user!.id) {
      return res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte depuis la console.' });
    }
    const target = AdminModel.findTargetUser(targetId);
    if (!target) return res.status(404).json({ error: 'Utilisateur introuvable.' });

    const files = AdminModel.deleteUserAndListFiles(targetId);
    for (const filename of files) {
      const resolved = path.resolve(UPLOADS_DIR, path.basename(filename));
      if (resolved.startsWith(UPLOADS_DIR + path.sep) && fs.existsSync(resolved)) {
        try {
          fs.unlinkSync(resolved);
        } catch {
          // ignore
        }
      }
    }

    logActivity({
      userId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: 'admin',
      action: 'delete',
      entityType: 'user',
      entityId: targetId,
      details: `Suppression du compte ${target.email}`,
    });
    res.json({ deleted: true });
  },

  getAcademics(_req: AuthedRequest, res: Response) {
    res.json(AdminModel.getAcademicSupervision());
  },

  getStorage(_req: AuthedRequest, res: Response) {
    res.json(AdminModel.getStorageSupervision());
  },

  flagDocument(req: AuthedRequest, res: Response) {
    const id = Number(req.params.id);
    const parsed = z
      .object({ is_flagged: z.boolean(), flag_reason: z.string().max(240).optional().default('') })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });

    AdminModel.flagDocument(id, parsed.data.is_flagged, parsed.data.flag_reason);
    logActivity({
      userId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: 'admin',
      action: parsed.data.is_flagged ? 'flag_file' : 'unflag_file',
      entityType: 'document',
      entityId: id,
      details: parsed.data.flag_reason || 'Mise à jour du signalement',
    });
    res.json({ updated: true });
  },

  getSettings(_req: AuthedRequest, res: Response) {
    res.json(AdminModel.getSettings());
  },

  updateSettings(req: AuthedRequest, res: Response) {
    const parsed = z
      .object({
        app_name: z.string().trim().min(2).max(60).optional(),
        slogan: z.string().trim().min(2).max(160).optional(),
        primary_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        accent_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
        max_file_size_mb: z.coerce.number().int().min(1).max(200).optional(),
        allowed_extensions: z.string().max(400).optional(),
        default_quota_mb: z.coerce.number().int().min(20).max(50000).optional(),
        maintenance_mode: z.boolean().optional(),
        general_announcement: z.string().max(500).optional(),
        terms_of_service: z.string().max(5000).optional(),
        subscription_amount_fcfa: z.coerce.number().int().min(500).max(5000000).optional(),
        payment_phone_number: z
          .string()
          .trim()
          .min(7)
          .max(30)
          .regex(/^[+0-9\s()-]{7,30}$/)
          .optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Paramètres invalides.' });

    const updated = AdminModel.updateSettings(parsed.data);
    logActivity({
      userId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: 'admin',
      action: 'update',
      entityType: 'application_settings',
      entityId: 1,
      details: 'Mise à jour des paramètres globaux de SORA',
    });
    res.json(updated);
  },

  broadcast(req: AuthedRequest, res: Response) {
    const parsed = z
      .object({ title: z.string().trim().min(2).max(120), message: z.string().trim().min(2).max(600) })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Titre et message requis.' });

    const userIds = AdminModel.listActiveUserIds();
    for (const userId of userIds) {
      createNotification({
        userId,
        type: 'admin',
        title: parsed.data.title,
        message: parsed.data.message,
        linkUrl: '/app/notifications',
      });
    }

    logActivity({
      userId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: 'admin',
      action: 'broadcast',
      entityType: 'notification',
      details: `Diffusion générale : ${parsed.data.title} (${userIds.length} destinataires)`,
    });
    res.json({ sent: userIds.length });
  },

  listLogs(req: AuthedRequest, res: Response) {
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));
    const action = String(req.query.action || '').trim();
    res.json(AdminModel.listActivityLogs(limit, action || undefined));
  },
};
