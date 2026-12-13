import type { Response } from 'express';
import { z } from 'zod';
import { AuthModel } from '../models/AuthModel.ts';
import { PaymentModel } from '../models/PaymentModel.ts';
import { createNotification, logActivity } from '../models/database.ts';
import type { AuthedRequest } from '../middlewares/authMiddleware.ts';

const submitPaymentSchema = z.object({
  provider: z.enum(['wave', 'orange_money']),
  sender_phone: z
    .string()
    .trim()
    .min(7, 'Numéro de téléphone expéditeur invalide')
    .max(30)
    .regex(/^[+0-9\s()-]{7,30}$/, 'Format de numéro de téléphone invalide'),
  payer_name: z.string().trim().max(120).optional().default(''),
  transaction_ref: z
    .string()
    .trim()
    .min(4, 'Référence de transaction trop courte (4 caractères min.)')
    .max(80)
    .regex(/^[A-Za-z0-9._\-\s]{4,80}$/, 'La référence contient des caractères non autorisés'),
});

const reviewPaymentSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  admin_note: z.string().trim().max(400).optional().default(''),
});

export const PaymentController = {
  getMyPayments(req: AuthedRequest, res: Response) {
    const user = AuthModel.getUserById(req.user!.id)!;
    const config = PaymentModel.getPublicConfig();
    const payments = PaymentModel.listByUser(user.id);
    res.json({
      user,
      config,
      payments,
    });
  },

  submitPayment(req: AuthedRequest, res: Response) {
    const user = req.user!;
    if (user.roleSlug === 'admin' || user.hasPaidAccess) {
      return res.status(400).json({ error: 'Votre compte dispose déjà d’un accès complet à SORA.' });
    }

    const parsed = submitPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      const firstError = parsed.error.issues[0]?.message || 'Veuillez vérifier les informations du versement.';
      return res.status(400).json({ error: firstError });
    }

    const { provider, sender_phone, payer_name, transaction_ref } = parsed.data;
    if (PaymentModel.findDuplicateActiveReference(transaction_ref, user.id)) {
      return res.status(409).json({
        error: 'Cette référence de transaction est déjà associée à un autre compte.',
      });
    }

    const payment = PaymentModel.createSubmission({
      userId: user.id,
      provider,
      senderPhone: sender_phone,
      payerName: payer_name || `${user.firstName} ${user.lastName}`,
      transactionRef: transaction_ref,
    });

    const providerLabel = provider === 'wave' ? 'Wave' : 'Orange Money';
    logActivity({
      userId: user.id,
      actorEmail: user.email,
      actorRole: user.roleSlug,
      action: 'payment_submit',
      entityType: 'payment',
      entityId: payment.id,
      details: `Soumission paiement ${providerLabel} (${payment.amount_fcfa} FCFA) · Réf. ${payment.transaction_ref}`,
    });

    // Notify all active admins about the new payment awaiting verification
    const adminIds = PaymentModel.listAdminIds();
    for (const adminId of adminIds) {
      createNotification({
        userId: adminId,
        type: 'admin',
        title: `Nouveau versement ${providerLabel} à valider`,
        message: `${user.firstName} ${user.lastName} (${user.email}) a soumis une référence ${providerLabel} (${payment.transaction_ref}) de ${payment.amount_fcfa.toLocaleString('fr-FR')} FCFA.`,
        linkUrl: '/admin/payments',
      });
    }

    const updatedUser = AuthModel.getUserById(user.id)!;
    const payments = PaymentModel.listByUser(user.id);
    const { recipient_phone: _hiddenRecipient, ...publicPayment } = payment;
    res.status(201).json({
      payment: publicPayment,
      user: updatedUser,
      payments,
    });
  },

  listAdminPayments(req: AuthedRequest, res: Response) {
    const data = PaymentModel.listAllForAdmin({
      status: String(req.query.status || '').trim(),
      provider: String(req.query.provider || '').trim(),
      q: String(req.query.q || '').trim(),
    });
    res.json(data);
  },

  reviewAdminPayment(req: AuthedRequest, res: Response) {
    const paymentId = Number(req.params.id);
    if (!Number.isInteger(paymentId) || paymentId <= 0) {
      return res.status(400).json({ error: 'Identifiant de paiement invalide.' });
    }

    const parsed = reviewPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Décision de validation invalide.' });
    }

    const updated = PaymentModel.reviewPayment({
      paymentId,
      reviewerId: req.user!.id,
      decision: parsed.data.decision,
      adminNote: parsed.data.admin_note,
    });

    if (!updated) {
      return res.status(404).json({ error: 'Versement introuvable.' });
    }

    const providerLabel = updated.provider === 'wave' ? 'Wave' : 'Orange Money';
    const isApproved = parsed.data.decision === 'approved';

    logActivity({
      userId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: 'admin',
      action: isApproved ? 'payment_approve' : 'payment_reject',
      entityType: 'payment',
      entityId: updated.id,
      details: `${isApproved ? 'Validation' : 'Refus'} paiement ${providerLabel} de ${updated.user_email} (Réf. ${updated.transaction_ref})`,
    });

    createNotification({
      userId: updated.user_id,
      type: 'admin',
      title: isApproved ? 'Accès SORA activé !' : 'Versement non validé',
      message: isApproved
        ? `Votre versement ${providerLabel} de ${updated.amount_fcfa.toLocaleString('fr-FR')} FCFA (Réf. ${updated.transaction_ref}) a été validé. Toutes les fonctionnalités de SORA sont désormais débloquées.`
        : `Votre soumission ${providerLabel} (Réf. ${updated.transaction_ref}) n’a pas pu être validée.${parsed.data.admin_note ? ` Motif : ${parsed.data.admin_note}` : ''}`,
      linkUrl: isApproved ? '/app' : '/activation',
    });

    res.json({ payment: updated });
  },
};
