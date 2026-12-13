import { db, DEFAULT_PAYMENT_AMOUNT_FCFA, DEFAULT_PAYMENT_PHONE } from './database.ts';
import { escapeLikePattern } from '../middlewares/authMiddleware.ts';

export type PaymentProvider = 'wave' | 'orange_money';
export type PaymentRecordStatus = 'pending' | 'approved' | 'rejected';

export interface PaymentConfig {
  amountFcfa: number;
  merchantName: string;
  recipientPhone?: string;
  providers: Array<{ id: PaymentProvider; label: string }>;
}

export interface PaymentRecord {
  id: number;
  user_id: number;
  provider: PaymentProvider;
  amount_fcfa: number;
  recipient_phone: string;
  sender_phone: string;
  payer_name: string;
  transaction_ref: string;
  status: PaymentRecordStatus;
  admin_note: string;
  reviewed_by: number | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  user_first_name?: string;
  user_last_name?: string;
  user_email?: string;
  reviewer_email?: string | null;
}

export const PaymentModel = {
  getConfig(): PaymentConfig & { recipientPhone: string } {
    const row = db
      .prepare(`SELECT subscription_amount_fcfa, payment_phone_number FROM application_settings WHERE id = 1`)
      .get() as { subscription_amount_fcfa?: number; payment_phone_number?: string } | undefined;

    return {
      amountFcfa: Number(row?.subscription_amount_fcfa) > 0 ? Number(row?.subscription_amount_fcfa) : DEFAULT_PAYMENT_AMOUNT_FCFA,
      merchantName: 'SORA · Compte Marchand',
      recipientPhone: (row?.payment_phone_number || '').trim() || DEFAULT_PAYMENT_PHONE,
      providers: [
        { id: 'wave', label: 'Wave' },
        { id: 'orange_money', label: 'Orange Money' },
      ],
    };
  },

  getPublicConfig(): PaymentConfig {
    const cfg = PaymentModel.getConfig();
    return {
      amountFcfa: cfg.amountFcfa,
      merchantName: cfg.merchantName,
      providers: cfg.providers,
    };
  },

  listByUser(userId: number): Array<Omit<PaymentRecord, 'recipient_phone'>> {
    return db
      .prepare(`
        SELECT p.id, p.user_id, p.provider, p.amount_fcfa, p.sender_phone, p.payer_name,
               p.transaction_ref, p.status, p.admin_note, p.reviewed_by, p.reviewed_at,
               p.created_at, p.updated_at,
               u.first_name AS user_first_name, u.last_name AS user_last_name, u.email AS user_email
        FROM payments p
        JOIN users u ON u.id = p.user_id
        WHERE p.user_id = ?
        ORDER BY p.created_at DESC, p.id DESC
      `)
      .all(userId) as unknown as Array<Omit<PaymentRecord, 'recipient_phone'>>;
  },

  findDuplicateActiveReference(transactionRef: string, excludeUserId?: number): boolean {
    const normalized = transactionRef.trim().toUpperCase();
    const row = excludeUserId
      ? (db
          .prepare(
            `SELECT id FROM payments WHERE UPPER(TRIM(transaction_ref)) = ? AND status IN ('pending', 'approved') AND user_id != ? LIMIT 1`
          )
          .get(normalized, excludeUserId) as { id: number } | undefined)
      : (db
          .prepare(
            `SELECT id FROM payments WHERE UPPER(TRIM(transaction_ref)) = ? AND status IN ('pending', 'approved') LIMIT 1`
          )
          .get(normalized) as { id: number } | undefined);
    return Boolean(row);
  },

  createSubmission(input: {
    userId: number;
    provider: PaymentProvider;
    senderPhone: string;
    payerName: string;
    transactionRef: string;
  }): PaymentRecord {
    const config = PaymentModel.getConfig();

    // Supersede any older pending submission from the same user so there is one active request to review
    db.prepare(`
      UPDATE payments
      SET status = 'rejected',
          admin_note = 'Remplacé par une nouvelle soumission de l’utilisateur.',
          updated_at = datetime('now')
      WHERE user_id = ? AND status = 'pending'
    `).run(input.userId);

    const res = db
      .prepare(`
        INSERT INTO payments (user_id, provider, amount_fcfa, recipient_phone, sender_phone, payer_name, transaction_ref, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
      `)
      .run(
        input.userId,
        input.provider,
        config.amountFcfa,
        config.recipientPhone,
        input.senderPhone.trim(),
        input.payerName.trim(),
        input.transactionRef.trim().toUpperCase()
      );

    db.prepare(`
      UPDATE users
      SET payment_status = 'pending', updated_at = datetime('now')
      WHERE id = ? AND payment_status != 'paid'
    `).run(input.userId);

    return PaymentModel.getById(Number(res.lastInsertRowid))!;
  },

  getById(id: number): PaymentRecord | null {
    const row = db
      .prepare(`
        SELECT p.*, u.first_name AS user_first_name, u.last_name AS user_last_name, u.email AS user_email,
               rev.email AS reviewer_email
        FROM payments p
        JOIN users u ON u.id = p.user_id
        LEFT JOIN users rev ON rev.id = p.reviewed_by
        WHERE p.id = ?
      `)
      .get(id) as unknown as PaymentRecord | undefined;
    return row ?? null;
  },

  listAllForAdmin(filters: { status?: string; provider?: string; q?: string }) {
    const clauses: string[] = ['1=1'];
    const params: Array<string | number> = [];

    if (filters.status && ['pending', 'approved', 'rejected'].includes(filters.status)) {
      clauses.push(`p.status = ?`);
      params.push(filters.status);
    }
    if (filters.provider && ['wave', 'orange_money'].includes(filters.provider)) {
      clauses.push(`p.provider = ?`);
      params.push(filters.provider);
    }
    if (filters.q) {
      const like = `%${escapeLikePattern(filters.q)}%`;
      clauses.push(
        `(u.first_name LIKE ? ESCAPE '\\' OR u.last_name LIKE ? ESCAPE '\\' OR u.email LIKE ? ESCAPE '\\' OR p.sender_phone LIKE ? ESCAPE '\\' OR p.transaction_ref LIKE ? ESCAPE '\\' OR p.payer_name LIKE ? ESCAPE '\\')`
      );
      params.push(like, like, like, like, like, like);
    }

    const payments = db
      .prepare(`
        SELECT p.*, u.first_name AS user_first_name, u.last_name AS user_last_name, u.email AS user_email,
               rev.email AS reviewer_email
        FROM payments p
        JOIN users u ON u.id = p.user_id
        LEFT JOIN users rev ON rev.id = p.reviewed_by
        WHERE ${clauses.join(' AND ')}
        ORDER BY CASE WHEN p.status = 'pending' THEN 0 ELSE 1 END, p.created_at DESC, p.id DESC
      `)
      .all(...params) as unknown as PaymentRecord[];

    const stats = db
      .prepare(`
        SELECT
          (SELECT COUNT(*) FROM payments WHERE status = 'pending') AS pending_count,
          (SELECT COUNT(*) FROM payments WHERE status = 'approved') AS approved_count,
          (SELECT COUNT(*) FROM payments WHERE status = 'rejected') AS rejected_count,
          (SELECT COALESCE(SUM(amount_fcfa), 0) FROM payments WHERE status = 'approved') AS total_revenue_fcfa,
          (SELECT COUNT(*) FROM payments WHERE status = 'approved' AND provider = 'wave') AS wave_approved_count,
          (SELECT COUNT(*) FROM payments WHERE status = 'approved' AND provider = 'orange_money') AS orange_approved_count
      `)
      .get() as Record<string, number>;

    return {
      payments,
      stats,
      config: PaymentModel.getConfig(),
    };
  },

  reviewPayment(input: {
    paymentId: number;
    reviewerId: number;
    decision: 'approved' | 'rejected';
    adminNote?: string;
  }): PaymentRecord | null {
    const payment = PaymentModel.getById(input.paymentId);
    if (!payment) return null;

    const note = (input.adminNote || '').trim();
    db.prepare(`
      UPDATE payments
      SET status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
      WHERE id = ?
    `).run(input.decision, note, input.reviewerId, input.paymentId);

    if (input.decision === 'approved') {
      db.prepare(`
        UPDATE users
        SET payment_status = 'paid', paid_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?
      `).run(payment.user_id);
    } else {
      // Only set user status to 'rejected' if they do not already have another approved payment
      const hasApproved = db
        .prepare(`SELECT id FROM payments WHERE user_id = ? AND status = 'approved' LIMIT 1`)
        .get(payment.user_id) as { id: number } | undefined;
      if (!hasApproved) {
        db.prepare(`
          UPDATE users
          SET payment_status = 'rejected', updated_at = datetime('now')
          WHERE id = ?
        `).run(payment.user_id);
      }
    }

    return PaymentModel.getById(input.paymentId);
  },

  listAdminIds(): number[] {
    const rows = db
      .prepare(`SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.slug = 'admin' AND u.status = 'active'`)
      .all() as Array<{ id: number }>;
    return rows.map((r) => r.id);
  },
};
