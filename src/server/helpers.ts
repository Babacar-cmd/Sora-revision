import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  academicProfiles,
  academicYears,
  activityLogs,
  appSettings,
  documents,
  folders,
  notes,
  notifications,
  payments,
  savedLinks,
  semesters,
  subjects,
  teachingUnits,
  users,
  videos,
} from '../db/schema.ts';
import type {
  AcademicProfile,
  AcademicYear,
  ActivityLogItem,
  ApplicationSettings,
  AuthUser,
  DocumentItem,
  FolderItem,
  NoteBlock,
  NoteItem,
  NotificationItem,
  PaymentConfig,
  PaymentProvider,
  PaymentRecord,
  SavedLinkItem,
  Semester,
  Subject,
  TeachingUnit,
  VideoItem,
} from '../models/sora.ts';

export const BOOTSTRAP_ADMIN_EMAIL = 'babacarousseynou.mbow@gmail.com';
export const UPLOADS_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'sora-uploads')
  : path.resolve(process.cwd(), 'uploads');

export const DEFAULT_INSTITUTIONS = [
  { id: 1, name: 'École Polytechnique de Thiès (EPT)', country: 'Sénégal', city: 'Thiès' },
  { id: 2, name: 'École Militaire de Santé (EMS)', country: 'Sénégal', city: 'Dakar' },
  { id: 3, name: 'École Supérieure Multinationale des Télécommunications (ESMT)', country: 'Sénégal', city: 'Dakar' },
  { id: 4, name: 'Prytanée Militaire de Saint-Louis (PMS)', country: 'Sénégal', city: 'Saint-Louis' },
  { id: 5, name: 'École Supérieure de Technologie et de Management (ESTM)', country: 'Sénégal', city: 'Dakar' },
  { id: 6, name: 'Université Cheikh Anta Diop (UCAD)', country: 'Sénégal', city: 'Dakar' },
  { id: 7, name: 'Université Gaston Berger (UGB)', country: 'Sénégal', city: 'Saint-Louis' },
  { id: 8, name: 'Université Alioune Diop de Bambey (UADB)', country: 'Sénégal', city: 'Bambey' },
  { id: 9, name: 'Université Assane Seck de Ziguinchor (UASZ)', country: 'Sénégal', city: 'Ziguinchor' },
  { id: 10, name: 'Sorbonne Université', country: 'France', city: 'Paris' },
  { id: 11, name: 'Université Paris-Saclay', country: 'France', city: 'Gif-sur-Yvette' },
  { id: 12, name: 'École Polytechnique Fédérale de Lausanne (EPFL)', country: 'Suisse', city: 'Lausanne' },
  { id: 13, name: 'Université de Montréal (UdeM)', country: 'Canada', city: 'Montréal' },
  { id: 14, name: 'Université Mohammed VI Polytechnique (UM6P)', country: 'Maroc', city: 'Benguerir' },
  { id: 15, name: 'Université Félix Houphouët-Boigny', country: 'Côte d’Ivoire', city: 'Abidjan' },
];

export const DEFAULT_NOTIFICATION_PREFS: Record<string, boolean> = {
  notes: true,
  documents: true,
  videos: true,
  admin: true,
  reminders: true,
};

export function ensureUploadsDir(): void {
  try {
    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
  } catch (err) {
    console.warn('Could not initialize uploads directory:', err);
  }
}

export function safeResolveUploadPath(storageFilename: string): string | null {
  if (!storageFilename || storageFilename.includes('/') || storageFilename.includes('\\') || storageFilename.includes('..')) {
    return null;
  }
  const resolved = path.resolve(UPLOADS_DIR, path.basename(storageFilename));
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    return null;
  }
  return resolved;
}

export function removeUploadFileIfExists(storageFilename: string): void {
  const fullPath = safeResolveUploadPath(storageFilename);
  if (fullPath && fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch {
      // non-fatal cleanup error
    }
  }
}

export function clampStr(val: unknown, maxLen: number): string {
  const s = typeof val === 'string' ? val.trim() : '';
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

export function parsePositiveInt(raw: unknown): number | null {
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) return null;
  return n;
}

export function toIso(val: Date | string | null | undefined): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

export function splitDisplayName(displayName: string | null | undefined, fallbackFirst = 'Utilisateur', fallbackLast = 'SORA') {
  const cleaned = (displayName || '').trim();
  if (!cleaned) return { firstName: fallbackFirst, lastName: fallbackLast };
  const parts = cleaned.split(/\s+/);
  return {
    firstName: clampStr(parts[0] || fallbackFirst, 80) || fallbackFirst,
    lastName: clampStr(parts.slice(1).join(' ') || fallbackLast, 80) || fallbackLast,
  };
}

export function blocksToPlainText(blocks: unknown): string {
  if (!Array.isArray(blocks)) return '';
  return blocks
    .map((b) => {
      if (!b || typeof b !== 'object') return '';
      const rec = b as NoteBlock;
      if (rec.type === 'table' && Array.isArray(rec.rows)) {
        return rec.rows.map((r) => (Array.isArray(r) ? r.join(' ') : '')).join('\n');
      }
      return String(rec.content || '');
    })
    .filter(Boolean)
    .join('\n');
}

export function detectVideoPlatform(url: string): { platform: string; thumbnailUrl: string } {
  const lower = url.toLowerCase();
  const ytMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{6,})/);
  if (ytMatch) {
    return {
      platform: 'YouTube',
      thumbnailUrl: `https://img.youtube.com/vi/${ytMatch[1]}/hqdefault.jpg`,
    };
  }
  if (lower.includes('vimeo.com')) return { platform: 'Vimeo', thumbnailUrl: '' };
  if (lower.includes('drive.google.com')) return { platform: 'Google Drive', thumbnailUrl: '' };
  return { platform: 'Lien vidéo', thumbnailUrl: '' };
}

export function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function wrapDbError(context: string, error: unknown): never {
  console.error(`[SQL Error] ${context}:`, error);
  throw new Error('Une erreur de base de données est survenue. Veuillez réessayer.', { cause: error });
}

export function toAuthUser(row: typeof users.$inferSelect): AuthUser {
  const roleSlug = row.roleSlug === 'admin' ? 'admin' : 'student';
  return {
    id: row.id,
    roleId: roleSlug === 'admin' ? 1 : 2,
    roleSlug,
    roleName: row.roleName || (roleSlug === 'admin' ? 'Administrateur' : 'Étudiant'),
    firstName: row.firstName,
    lastName: row.lastName,
    email: row.email,
    emailVerifiedAt: row.emailVerifiedAt ? toIso(row.emailVerifiedAt) : null,
    status: row.status === 'suspended' ? 'suspended' : 'active',
    paymentStatus: (row.paymentStatus as AuthUser['paymentStatus']) || 'unpaid',
    paidAt: row.paidAt ? toIso(row.paidAt) : null,
    hasPaidAccess: roleSlug === 'admin' || Boolean(row.hasPaidAccess),
    themeMode: (row.themeMode as AuthUser['themeMode']) || 'light',
    themeAccent: row.themeAccent || 'electric-blue',
    notificationPrefs: row.notificationPrefs || { ...DEFAULT_NOTIFICATION_PREFS },
    permissions: roleSlug === 'admin' ? ['admin:*', 'student:*'] : ['student:*'],
  };
}

export function toAcademicProfile(row: typeof academicProfiles.$inferSelect): AcademicProfile {
  return {
    id: row.id,
    user_id: row.userId,
    institution_id: null,
    institution_name: row.institutionName,
    country: row.country,
    study_level: row.studyLevel,
    field_of_study: row.fieldOfStudy,
    specialty: row.specialty,
    current_academic_year: row.currentAcademicYear,
    avatar_url: row.avatarUrl,
    bio: row.bio,
  };
}

export function toPaymentRecord(
  row: typeof payments.$inferSelect,
  extras?: {
    userFirstName?: string;
    userLastName?: string;
    userEmail?: string;
    reviewerEmail?: string | null;
  }
): PaymentRecord {
  return {
    id: row.id,
    user_id: row.userId,
    provider: (row.provider === 'orange_money' ? 'orange_money' : 'wave') as PaymentProvider,
    amount_fcfa: row.amountFcfa,
    sender_phone: row.senderPhone,
    payer_name: row.payerName,
    transaction_ref: row.transactionRef,
    status: (row.status as PaymentRecord['status']) || 'pending',
    admin_note: row.adminNote,
    reviewed_by: row.reviewedBy ?? null,
    reviewed_at: row.reviewedAt ? toIso(row.reviewedAt) : null,
    created_at: toIso(row.createdAt),
    updated_at: toIso(row.updatedAt),
    user_first_name: extras?.userFirstName,
    user_last_name: extras?.userLastName,
    user_email: extras?.userEmail,
    reviewer_email: extras?.reviewerEmail ?? null,
  };
}

export function toAcademicYear(row: typeof academicYears.$inferSelect): AcademicYear {
  return {
    id: row.id,
    user_id: row.userId,
    label: row.label,
    start_date: row.startDate,
    end_date: row.endDate,
    is_current: row.isCurrent,
    is_archived: row.isArchived,
    created_at: toIso(row.createdAt),
  };
}

export function toSemester(row: typeof semesters.$inferSelect): Semester {
  return {
    id: row.id,
    user_id: row.userId,
    academic_year_id: row.academicYearId,
    name: row.name,
    description: row.description,
    period_start: row.periodStart,
    period_end: row.periodEnd,
    is_archived: row.isArchived,
    created_at: toIso(row.createdAt),
  };
}

export function toTeachingUnit(row: typeof teachingUnits.$inferSelect): TeachingUnit {
  return {
    id: row.id,
    user_id: row.userId,
    semester_id: row.semesterId,
    code: row.code,
    title: row.title,
    description: row.description,
    coefficient: row.coefficient,
    credits: row.credits,
    created_at: toIso(row.createdAt),
  };
}

export function toSubject(row: typeof subjects.$inferSelect): Subject {
  return {
    id: row.id,
    user_id: row.userId,
    teaching_unit_id: row.teachingUnitId,
    name: row.name,
    code: row.code,
    description: row.description,
    teacher: row.teacher,
    coefficient: row.coefficient,
    credits: row.credits,
    color: row.color,
    icon: row.icon,
    is_favorite: row.isFavorite,
    is_archived: row.isArchived,
    created_at: toIso(row.createdAt),
    updated_at: toIso(row.updatedAt),
  };
}

export function toNote(row: typeof notes.$inferSelect): NoteItem {
  return {
    id: row.id,
    user_id: row.userId,
    subject_id: row.subjectId,
    title: row.title,
    content_json: row.contentJson,
    plain_text: row.plainText,
    category: row.category,
    is_pinned: row.isPinned,
    is_archived: row.isArchived,
    version: row.version,
    created_at: toIso(row.createdAt),
    updated_at: toIso(row.updatedAt),
  };
}

export function toFolder(row: typeof folders.$inferSelect): FolderItem {
  return {
    id: row.id,
    subject_id: row.subjectId,
    name: row.name,
    created_at: toIso(row.createdAt),
  };
}

export function toDocument(row: typeof documents.$inferSelect): DocumentItem {
  return {
    id: row.id,
    subject_id: row.subjectId,
    folder_id: row.folderId ?? null,
    original_name: row.originalName,
    display_name: row.displayName,
    mime_type: row.mimeType,
    extension: row.extension,
    size_bytes: Number(row.sizeBytes) || 0,
    description: row.description,
    is_important: row.isImportant,
    is_flagged: row.isFlagged,
    created_at: toIso(row.createdAt),
    updated_at: toIso(row.updatedAt),
  };
}

export function toVideo(row: typeof videos.$inferSelect): VideoItem {
  return {
    id: row.id,
    subject_id: row.subjectId,
    title: row.title,
    description: row.description,
    source_type: row.sourceType === 'upload' ? 'upload' : 'url',
    url: row.url,
    platform: row.platform,
    thumbnail_url: row.thumbnailUrl,
    category: row.category,
    size_bytes: Number(row.sizeBytes) || 0,
    created_at: toIso(row.createdAt),
  };
}

export function toSavedLink(row: typeof savedLinks.$inferSelect): SavedLinkItem {
  return {
    id: row.id,
    subject_id: row.subjectId,
    title: row.title,
    url: row.url,
    description: row.description,
    category: row.category,
    domain: row.domain,
    created_at: toIso(row.createdAt),
  };
}

export function toNotification(row: typeof notifications.$inferSelect): NotificationItem {
  return {
    id: row.id,
    type: row.type,
    title: row.title,
    message: row.message,
    is_read: row.isRead,
    link_url: row.linkUrl,
    created_at: toIso(row.createdAt),
  };
}

export function toActivityLog(row: typeof activityLogs.$inferSelect): ActivityLogItem {
  return {
    id: row.id,
    user_id: row.userId ?? null,
    actor_email: row.actorEmail,
    actor_role: row.actorRole,
    action: row.action,
    entity_type: row.entityType,
    entity_id: row.entityId ?? null,
    details: row.details,
    created_at: toIso(row.createdAt),
  };
}

export async function getOrCreateSettings(): Promise<typeof appSettings.$inferSelect> {
  try {
    const [existing] = await db.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);
    if (existing) return existing;
    const [inserted] = await db
      .insert(appSettings)
      .values({ id: 1 })
      .onConflictDoNothing()
      .returning();
    if (inserted) return inserted;
    const [reloaded] = await db.select().from(appSettings).where(eq(appSettings.id, 1)).limit(1);
    return reloaded;
  } catch (error) {
    wrapDbError('getOrCreateSettings', error);
  }
}

export function toPublicSettings(row: typeof appSettings.$inferSelect): ApplicationSettings {
  return {
    app_name: row.appName,
    slogan: row.slogan,
    logo_url: row.logoUrl,
    primary_color: row.primaryColor,
    accent_color: row.accentColor,
    max_file_size_mb: row.maxFileSizeMb,
    allowed_extensions: row.allowedExtensions,
    default_quota_mb: row.defaultQuotaMb,
    maintenance_mode: row.maintenanceMode,
    general_announcement: row.generalAnnouncement,
    terms_of_service: row.termsOfService,
    subscription_amount_fcfa: row.subscriptionAmountFcfa,
  };
}

export function buildPaymentConfig(amountFcfa: number, merchantName: string, recipientPhone?: string): PaymentConfig {
  const cfg: PaymentConfig = {
    amountFcfa,
    merchantName,
    providers: [
      { id: 'wave', label: 'Wave' },
      { id: 'orange_money', label: 'Orange Money' },
    ],
  };
  if (recipientPhone) cfg.recipientPhone = recipientPhone;
  return cfg;
}

export async function logActivity(params: {
  userId: number | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId?: number | null;
  details: string;
}): Promise<void> {
  try {
    await db.insert(activityLogs).values({
      userId: params.userId,
      actorEmail: clampStr(params.actorEmail, 160),
      actorRole: clampStr(params.actorRole, 32),
      action: clampStr(params.action, 80),
      entityType: clampStr(params.entityType, 60),
      entityId: params.entityId ?? null,
      details: clampStr(params.details, 500),
    });
  } catch (error) {
    console.error('Non-blocking activity log insert failed:', error);
  }
}

export async function createNotification(params: {
  userId: number;
  type: string;
  title: string;
  message: string;
  linkUrl?: string;
}): Promise<void> {
  try {
    await db.insert(notifications).values({
      userId: params.userId,
      type: clampStr(params.type, 40) || 'info',
      title: clampStr(params.title, 160) || 'Notification SORA',
      message: clampStr(params.message, 600),
      isRead: 0,
      linkUrl: clampStr(params.linkUrl || '', 200),
    });
  } catch (error) {
    console.error('Non-blocking notification insert failed:', error);
  }
}
