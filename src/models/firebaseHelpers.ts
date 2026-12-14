import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { signInWithPopup, signOut } from 'firebase/auth';
import { auth, BOOTSTRAP_ADMIN_EMAIL, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import type {
  AcademicProfile,
  AcademicYear,
  ActivityLogItem,
  ApplicationSettings,
  AuthUser,
  DocumentItem,
  FolderItem,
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
} from './sora';

export class ApiError extends Error {
  status: number;
  payload?: Record<string, unknown>;
  constructor(message: string, status: number, payload?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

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

export const DEFAULT_PUBLIC_CONFIG = {
  hasAdminAccount: false,
  adminUid: '',
  appName: 'SORA',
  slogan: 'Organise tes études, construis ta réussite.',
  logoUrl: '/icon.svg',
  primaryColor: '#0B162C',
  accentColor: '#2563EB',
  maxFileSizeMb: 25,
  allowedExtensions: 'pdf,doc,docx,xls,xlsx,ppt,pptx,txt,png,jpg,jpeg,webp,gif,zip,mp4,webm',
  maintenanceMode: 0,
  generalAnnouncement: '',
  termsOfService:
    'SORA respecte la confidentialité stricte des données académiques personnelles de chaque étudiant. Les notes privées et documents personnels appartiennent exclusivement à leur auteur.',
  subscriptionAmountFcfa: 15000,
  merchantName: 'SORA · Compte Marchand',
};

export const DEFAULT_ADMIN_CONFIG = {
  paymentPhoneNumber: '+221 78 454 47 15',
  defaultQuotaMb: 500,
};

export const DEFAULT_NOTIFICATION_PREFS: Record<string, boolean> = {
  notes: true,
  documents: true,
  videos: true,
  admin: true,
  reminders: true,
};

let idSeed = 0;
export function generateNumericId(): number {
  idSeed = (idSeed + 1) % 900;
  return Date.now() * 1000 + 100 + idSeed;
}

export function uidToNumericId(uid: string): number {
  let hash = 7;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) % 900000000;
  }
  return Math.max(1000, hash);
}

export function clampStr(val: unknown, maxLen: number): string {
  const s = typeof val === 'string' ? val.trim() : '';
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

export function toIsoString(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export function isPermissionError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('permission-denied') || msg.includes('Missing or insufficient permissions');
}

export function wrapFirestoreError(err: unknown, op: OperationType, path: string): never {
  if (err instanceof ApiError) throw err;
  if (isPermissionError(err)) {
    handleFirestoreError(err, op, path);
  }
  const msg = err instanceof Error ? err.message : 'Erreur de synchronisation cloud.';
  throw new ApiError(msg, 500);
}

export function requireUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new ApiError('Authentification requise.', 401);
  return uid;
}

export function toAuthUser(raw: Record<string, unknown>): AuthUser {
  const roleSlug = raw.roleSlug === 'admin' ? 'admin' : 'student';
  const paymentStatus = (raw.paymentStatus as AuthUser['paymentStatus']) || (roleSlug === 'admin' ? 'exempt' : 'unpaid');
  const hasPaidAccess = roleSlug === 'admin' || Boolean(raw.hasPaidAccess);
  return {
    id: Number(raw.numericId) || uidToNumericId(String(raw.uid || '')),
    roleId: roleSlug === 'admin' ? 1 : 2,
    roleSlug,
    roleName: String(raw.roleName || (roleSlug === 'admin' ? 'Administrateur' : 'Étudiant')),
    firstName: String(raw.firstName || 'Utilisateur'),
    lastName: String(raw.lastName || 'SORA'),
    email: String(raw.email || ''),
    emailVerifiedAt: auth.currentUser?.emailVerified ? toIsoString(raw.createdAt) : null,
    status: raw.status === 'suspended' ? 'suspended' : 'active',
    paymentStatus,
    paidAt: raw.paidAt ? String(raw.paidAt) : null,
    hasPaidAccess,
    themeMode: (raw.themeMode as AuthUser['themeMode']) || 'light',
    themeAccent: String(raw.themeAccent || 'electric-blue'),
    notificationPrefs: (raw.notificationPrefs as Record<string, boolean>) || { ...DEFAULT_NOTIFICATION_PREFS },
    permissions: roleSlug === 'admin' ? ['admin:*', 'student:*'] : ['student:*'],
  };
}

export function toAcademicProfile(raw: Record<string, unknown>): AcademicProfile {
  return {
    id: Number(raw.numericId) || 1,
    user_id: Number(raw.numericId) || 1,
    institution_id: null,
    institution_name: String(raw.institutionName || ''),
    country: String(raw.country || 'Sénégal'),
    study_level: String(raw.studyLevel || ''),
    field_of_study: String(raw.fieldOfStudy || ''),
    specialty: String(raw.specialty || ''),
    current_academic_year: String(raw.currentAcademicYear || '2026-2027'),
    avatar_url: String(raw.avatarUrl || ''),
    bio: String(raw.bio || ''),
  };
}

export function toPaymentRecord(raw: Record<string, unknown>): PaymentRecord {
  return {
    id: Number(raw.id),
    user_id: Number(raw.userNumericId) || 1,
    provider: (raw.provider === 'orange_money' ? 'orange_money' : 'wave') as PaymentProvider,
    amount_fcfa: Number(raw.amountFcfa) || 15000,
    sender_phone: String(raw.senderPhone || ''),
    payer_name: String(raw.payerName || ''),
    transaction_ref: String(raw.transactionRef || ''),
    status: (raw.status as PaymentRecord['status']) || 'pending',
    admin_note: String(raw.adminNote || ''),
    reviewed_by: raw.reviewedBy ? uidToNumericId(String(raw.reviewedBy)) : null,
    reviewed_at: raw.reviewedAt ? String(raw.reviewedAt) : null,
    created_at: toIsoString(raw.createdAt),
    updated_at: toIsoString(raw.updatedAt),
    user_first_name: String(raw.userFirstName || ''),
    user_last_name: String(raw.userLastName || ''),
    user_email: String(raw.userEmail || ''),
    reviewer_email: raw.reviewerEmail ? String(raw.reviewerEmail) : null,
  };
}

export function toAcademicYear(raw: Record<string, unknown>): AcademicYear {
  return {
    id: Number(raw.id),
    user_id: uidToNumericId(String(raw.userId || '')),
    label: String(raw.label || ''),
    start_date: String(raw.startDate || ''),
    end_date: String(raw.endDate || ''),
    is_current: Number(raw.isCurrent) || 0,
    is_archived: Number(raw.isArchived) || 0,
    created_at: toIsoString(raw.createdAt),
  };
}

export function toSemester(raw: Record<string, unknown>): Semester {
  return {
    id: Number(raw.id),
    user_id: uidToNumericId(String(raw.userId || '')),
    academic_year_id: Number(raw.academicYearId),
    name: String(raw.name || ''),
    description: String(raw.description || ''),
    period_start: String(raw.periodStart || ''),
    period_end: String(raw.periodEnd || ''),
    is_archived: Number(raw.isArchived) || 0,
    created_at: toIsoString(raw.createdAt),
  };
}

export function toTeachingUnit(raw: Record<string, unknown>): TeachingUnit {
  return {
    id: Number(raw.id),
    user_id: uidToNumericId(String(raw.userId || '')),
    semester_id: Number(raw.semesterId),
    code: String(raw.code || ''),
    title: String(raw.title || ''),
    description: String(raw.description || ''),
    coefficient: Number(raw.coefficient) || 0,
    credits: Number(raw.credits) || 0,
    created_at: toIsoString(raw.createdAt),
  };
}

export function toSubject(raw: Record<string, unknown>): Subject {
  return {
    id: Number(raw.id),
    user_id: uidToNumericId(String(raw.userId || '')),
    teaching_unit_id: Number(raw.teachingUnitId),
    name: String(raw.name || ''),
    code: String(raw.code || ''),
    description: String(raw.description || ''),
    teacher: String(raw.teacher || ''),
    coefficient: Number(raw.coefficient) || 0,
    credits: Number(raw.credits) || 0,
    color: String(raw.color || '#2563EB'),
    icon: String(raw.icon || 'book'),
    is_favorite: Number(raw.isFavorite) || 0,
    is_archived: Number(raw.isArchived) || 0,
    created_at: toIsoString(raw.createdAt),
    updated_at: toIsoString(raw.updatedAt),
  };
}

export function toNote(raw: Record<string, unknown>): NoteItem {
  return {
    id: Number(raw.id),
    user_id: uidToNumericId(String(raw.userId || '')),
    subject_id: Number(raw.subjectId),
    title: String(raw.title || ''),
    content_json: String(raw.contentJson || '[]'),
    plain_text: String(raw.plainText || ''),
    category: String(raw.category || 'Cours'),
    is_pinned: Number(raw.isPinned) || 0,
    is_archived: Number(raw.isArchived) || 0,
    version: Number(raw.version) || 1,
    created_at: toIsoString(raw.createdAt),
    updated_at: toIsoString(raw.updatedAt),
  };
}

export function toFolder(raw: Record<string, unknown>): FolderItem {
  return {
    id: Number(raw.id),
    subject_id: Number(raw.subjectId),
    name: String(raw.name || ''),
    created_at: toIsoString(raw.createdAt),
  };
}

export function toDocument(raw: Record<string, unknown>): DocumentItem {
  const folderId = Number(raw.folderId) || 0;
  return {
    id: Number(raw.id),
    subject_id: Number(raw.subjectId),
    folder_id: folderId > 0 ? folderId : null,
    original_name: String(raw.originalName || ''),
    display_name: String(raw.displayName || ''),
    mime_type: String(raw.mimeType || 'application/octet-stream'),
    extension: String(raw.extension || ''),
    size_bytes: Number(raw.sizeBytes) || 0,
    description: String(raw.description || ''),
    is_important: Number(raw.isImportant) || 0,
    is_flagged: Number(raw.isFlagged) || 0,
    created_at: toIsoString(raw.createdAt),
    updated_at: toIsoString(raw.updatedAt),
  };
}

export function toVideo(raw: Record<string, unknown>): VideoItem {
  return {
    id: Number(raw.id),
    subject_id: Number(raw.subjectId),
    title: String(raw.title || ''),
    description: String(raw.description || ''),
    source_type: raw.sourceType === 'upload' ? 'upload' : 'url',
    url: String(raw.url || ''),
    platform: String(raw.platform || 'Lien vidéo'),
    thumbnail_url: String(raw.thumbnailUrl || ''),
    category: String(raw.category || 'Cours'),
    size_bytes: Number(raw.sizeBytes) || 0,
    created_at: toIsoString(raw.createdAt),
  };
}

export function toSavedLink(raw: Record<string, unknown>): SavedLinkItem {
  return {
    id: Number(raw.id),
    subject_id: Number(raw.subjectId),
    title: String(raw.title || ''),
    url: String(raw.url || ''),
    description: String(raw.description || ''),
    category: String(raw.category || 'Ressource'),
    domain: String(raw.domain || ''),
    created_at: toIsoString(raw.createdAt),
  };
}

export function toNotification(raw: Record<string, unknown>): NotificationItem {
  return {
    id: Number(raw.id),
    type: String(raw.type || 'info'),
    title: String(raw.title || ''),
    message: String(raw.message || ''),
    is_read: Number(raw.isRead) || 0,
    link_url: String(raw.linkUrl || ''),
    created_at: toIsoString(raw.createdAt),
  };
}

export function toActivityLog(raw: Record<string, unknown>): ActivityLogItem {
  const eid = Number(raw.entityId) || 0;
  return {
    id: Number(raw.id),
    user_id: uidToNumericId(String(raw.userId || '')),
    actor_email: String(raw.actorEmail || ''),
    actor_role: String(raw.actorRole || 'student'),
    action: String(raw.action || ''),
    entity_type: String(raw.entityType || ''),
    entity_id: eid > 0 ? eid : null,
    details: String(raw.details || ''),
    created_at: toIsoString(raw.createdAt),
  };
}

export async function getPublicConfigDoc(): Promise<{
  hasAdminAccount: boolean;
  settings: ApplicationSettings;
  merchantName: string;
}> {
  const path = 'publicConfig/app';
  try {
    const snap = await getDoc(doc(db, 'publicConfig', 'app'));
    const raw = snap.exists() ? snap.data() : {};
    return {
      hasAdminAccount: Boolean(raw.hasAdminAccount),
      merchantName: String(raw.merchantName || DEFAULT_PUBLIC_CONFIG.merchantName),
      settings: {
        app_name: String(raw.appName || DEFAULT_PUBLIC_CONFIG.appName),
        slogan: String(raw.slogan || DEFAULT_PUBLIC_CONFIG.slogan),
        logo_url: String(raw.logoUrl || DEFAULT_PUBLIC_CONFIG.logoUrl),
        primary_color: String(raw.primaryColor || DEFAULT_PUBLIC_CONFIG.primaryColor),
        accent_color: String(raw.accentColor || DEFAULT_PUBLIC_CONFIG.accentColor),
        max_file_size_mb: Number(raw.maxFileSizeMb ?? DEFAULT_PUBLIC_CONFIG.maxFileSizeMb),
        allowed_extensions: String(raw.allowedExtensions || DEFAULT_PUBLIC_CONFIG.allowedExtensions),
        default_quota_mb: DEFAULT_ADMIN_CONFIG.defaultQuotaMb,
        maintenance_mode: Number(raw.maintenanceMode ?? 0),
        general_announcement: String(raw.generalAnnouncement || ''),
        terms_of_service: String(raw.termsOfService || DEFAULT_PUBLIC_CONFIG.termsOfService),
        subscription_amount_fcfa: Number(raw.subscriptionAmountFcfa ?? DEFAULT_PUBLIC_CONFIG.subscriptionAmountFcfa),
      },
    };
  } catch (err) {
    wrapFirestoreError(err, OperationType.GET, path);
  }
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

export async function logActivity(
  action: string,
  entityType: string,
  entityId: number,
  details: string,
  actorRole = 'student'
): Promise<void> {
  const current = auth.currentUser;
  if (!current) return;
  const id = generateNumericId();
  try {
    await setDoc(doc(db, 'activityLogs', String(id)), {
      id,
      userId: current.uid,
      actorEmail: clampStr(current.email || '', 160),
      actorRole: clampStr(actorRole, 32),
      action: clampStr(action, 80),
      entityType: clampStr(entityType, 60),
      entityId: Math.max(0, Math.floor(entityId)),
      details: clampStr(details, 500),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking audit log write
  }
}

export async function createNotificationDoc(
  targetUserId: string,
  type: string,
  title: string,
  message: string,
  linkUrl = ''
): Promise<void> {
  const id = generateNumericId();
  try {
    await setDoc(doc(db, 'notifications', String(id)), {
      id,
      userId: targetUserId,
      type: clampStr(type, 40) || 'info',
      title: clampStr(title, 160) || 'Notification SORA',
      message: clampStr(message, 600),
      isRead: 0,
      linkUrl: clampStr(linkUrl, 200),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    wrapFirestoreError(err, OperationType.CREATE, `notifications/${id}`);
  }
}

export async function loadSessionForCurrentUser(): Promise<{
  user: AuthUser;
  profile: AcademicProfile | null;
} | null> {
  const fbUser = auth.currentUser;
  if (!fbUser) return null;

  const userRef = doc(db, 'users', fbUser.uid);
  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (err) {
    wrapFirestoreError(err, OperationType.GET, `users/${fbUser.uid}`);
  }

  if (!userSnap.exists()) {
    return null;
  }

  const userData = userSnap.data();
  if (userData.status === 'suspended') {
    await signOut(auth);
    throw new ApiError('Votre compte est temporairement suspendu. Contactez l’administrateur SORA.', 403);
  }

  let profile: AcademicProfile | null = null;
  try {
    const profSnap = await getDoc(doc(db, 'academicProfiles', fbUser.uid));
    if (profSnap.exists()) {
      profile = toAcademicProfile(profSnap.data());
    }
  } catch (err) {
    wrapFirestoreError(err, OperationType.GET, `academicProfiles/${fbUser.uid}`);
  }

  return { user: toAuthUser(userData), profile };
}

function splitDisplayName(displayName: string | null, fallbackFirst = 'Utilisateur', fallbackLast = 'SORA') {
  const cleaned = (displayName || '').trim();
  if (!cleaned) return { firstName: fallbackFirst, lastName: fallbackLast };
  const parts = cleaned.split(/\s+/);
  return {
    firstName: clampStr(parts[0] || fallbackFirst, 80) || fallbackFirst,
    lastName: clampStr(parts.slice(1).join(' ') || fallbackLast, 80) || fallbackLast,
  };
}

export async function installAdminWithGoogle(override?: {
  firstName?: string;
  lastName?: string;
}): Promise<{ user: AuthUser; profile: AcademicProfile | null }> {
  const cred = await signInWithPopup(auth, googleProvider);
  const fbUser = cred.user;
  const email = (fbUser.email || '').toLowerCase();

  if (!fbUser.emailVerified) {
    await signOut(auth);
    throw new ApiError('Votre adresse e-mail Google doit être vérifiée.', 403);
  }

  if (email !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    await signOut(auth);
    throw new ApiError(
      `Seul le compte administrateur autorisé (${BOOTSTRAP_ADMIN_EMAIL}) peut initialiser la plateforme SORA.`,
      403
    );
  }

  const names = splitDisplayName(fbUser.displayName, 'Administrateur', 'SORA');
  const firstName = clampStr(override?.firstName || names.firstName, 80) || 'Administrateur';
  const lastName = clampStr(override?.lastName || names.lastName, 80) || 'SORA';
  const numericId = uidToNumericId(fbUser.uid);
  const nowIso = new Date().toISOString();

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'admins', fbUser.uid), {
      userId: fbUser.uid,
      email,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', fbUser.uid), {
      uid: fbUser.uid,
      numericId,
      roleSlug: 'admin',
      roleName: 'Administrateur',
      firstName,
      lastName,
      email,
      status: 'active',
      paymentStatus: 'exempt',
      paidAt: nowIso,
      hasPaidAccess: true,
      themeMode: 'light',
      themeAccent: 'electric-blue',
      notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS },
      storageQuotaMb: 2048,
      lastLoginAt: nowIso,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'publicConfig', 'app'), {
      ...DEFAULT_PUBLIC_CONFIG,
      hasAdminAccount: true,
      adminUid: fbUser.uid,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'adminConfig', 'settings'), {
      ...DEFAULT_ADMIN_CONFIG,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    wrapFirestoreError(err, OperationType.WRITE, `admins/${fbUser.uid}`);
  }

  await logActivity('admin_installed', 'user', numericId, 'Installation initiale de l’administrateur SORA', 'admin');
  const session = await loadSessionForCurrentUser();
  if (!session) throw new ApiError('Impossible de charger la session administrateur.', 500);
  return session;
}

export async function signInOrRegisterStudentWithGoogle(): Promise<{
  user: AuthUser;
  profile: AcademicProfile | null;
  isNew: boolean;
}> {
  const pub = await getPublicConfigDoc();
  if (!pub.hasAdminAccount) {
    throw new ApiError('Le compte administrateur doit être installé avant toute connexion.', 409, {
      code: 'ADMIN_SETUP_REQUIRED',
    });
  }

  const cred = await signInWithPopup(auth, googleProvider);
  const fbUser = cred.user;
  const email = (fbUser.email || '').toLowerCase();

  if (!fbUser.emailVerified) {
    await signOut(auth);
    throw new ApiError('Votre compte Google doit posséder une adresse e-mail vérifiée.', 403);
  }

  const userRef = doc(db, 'users', fbUser.uid);
  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    wrapFirestoreError(err, OperationType.GET, `users/${fbUser.uid}`);
  }

  const nowIso = new Date().toISOString();
  let isNew = false;

  if (!snap.exists()) {
    isNew = true;
    const isBootstrapAdmin = email === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
    const names = splitDisplayName(fbUser.displayName);
    const numericId = uidToNumericId(fbUser.uid);
    try {
      if (isBootstrapAdmin) {
        await setDoc(doc(db, 'admins', fbUser.uid), {
          userId: fbUser.uid,
          email,
          createdAt: serverTimestamp(),
        });
      }
      await setDoc(userRef, {
        uid: fbUser.uid,
        numericId,
        roleSlug: isBootstrapAdmin ? 'admin' : 'student',
        roleName: isBootstrapAdmin ? 'Administrateur' : 'Étudiant',
        firstName: names.firstName,
        lastName: names.lastName,
        email,
        status: 'active',
        paymentStatus: isBootstrapAdmin ? 'exempt' : 'unpaid',
        paidAt: isBootstrapAdmin ? nowIso : '',
        hasPaidAccess: isBootstrapAdmin,
        themeMode: 'light',
        themeAccent: 'electric-blue',
        notificationPrefs: { ...DEFAULT_NOTIFICATION_PREFS },
        storageQuotaMb: isBootstrapAdmin ? 2048 : 500,
        lastLoginAt: nowIso,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      wrapFirestoreError(err, OperationType.CREATE, `users/${fbUser.uid}`);
    }

    await createNotificationDoc(
      fbUser.uid,
      'welcome',
      'Bienvenue sur SORA',
      isBootstrapAdmin
        ? 'Votre console Administrateur est prête.'
        : 'Finalisez votre règlement de 15 000 FCFA via Wave ou Orange Money pour débloquer toutes les fonctionnalités.',
      isBootstrapAdmin ? '/admin' : '/activation'
    );
    await logActivity('user_registered', 'user', numericId, `Compte créé via Google (${email})`, isBootstrapAdmin ? 'admin' : 'student');
  } else {
    const existingData = snap.data();
    if (existingData.status === 'suspended') {
      await signOut(auth);
      throw new ApiError('Votre compte est temporairement suspendu. Contactez l’administrateur SORA.', 403);
    }
    try {
      await updateDoc(userRef, {
        lastLoginAt: nowIso,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // ignore non-critical lastLoginAt update error
    }
  }

  const session = await loadSessionForCurrentUser();
  if (!session) throw new ApiError('Session introuvable après connexion.', 500);
  return { ...session, isNew };
}

export async function listUserDocs(collectionName: string, uid: string, maxItems = 200) {
  try {
    const q = query(collection(db, collectionName), where('userId', '==', uid), limit(maxItems));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ docId: d.id, data: d.data() }));
  } catch (err) {
    wrapFirestoreError(err, OperationType.LIST, collectionName);
  }
}
