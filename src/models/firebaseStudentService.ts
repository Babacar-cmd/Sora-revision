import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { signOut } from 'firebase/auth';
import { auth, db, OperationType } from '../firebase';
import { deleteMediaBlob, saveMediaBlob } from './localMediaStore';
import {
  ApiError,
  buildPaymentConfig,
  clampStr,
  createNotificationDoc,
  DEFAULT_INSTITUTIONS,
  DEFAULT_NOTIFICATION_PREFS,
  generateNumericId,
  getPublicConfigDoc,
  listUserDocs,
  loadSessionForCurrentUser,
  logActivity,
  requireUid,
  toAcademicProfile,
  toAcademicYear,
  toDocument,
  toFolder,
  toNote,
  toNotification,
  toPaymentRecord,
  toSavedLink,
  toSemester,
  toSubject,
  toTeachingUnit,
  toVideo,
  uidToNumericId,
  wrapFirestoreError,
} from './firebaseHelpers';
import type { NoteBlock, PaymentProvider } from './sora';

function parseBody(body?: BodyInit | null): Record<string, unknown> {
  if (!body || typeof body !== 'string') return {};
  try {
    return JSON.parse(body) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function blocksToPlainText(blocks: unknown): string {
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

function detectVideoPlatform(url: string): { platform: string; thumbnailUrl: string } {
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

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

export async function handleStudentApi(
  pathname: string,
  searchParams: URLSearchParams,
  method: string,
  rawBody?: BodyInit | null
): Promise<unknown> {
  const m = method.toUpperCase();
  const body = rawBody instanceof FormData ? {} : parseBody(rawBody);

  // ---------- PUBLIC CONFIG ----------
  if (pathname === '/api/public/config' && m === 'GET') {
    const pub = await getPublicConfigDoc();
    return {
      settings: pub.settings,
      institutions: DEFAULT_INSTITUTIONS,
      hasAdminAccount: pub.hasAdminAccount,
      requiresAdminSetup: !pub.hasAdminAccount,
      adminBootstrapAvailable: !pub.hasAdminAccount,
      adminPasscodeConfigured: false,
    };
  }

  // ---------- AUTH ROUTES ----------
  if (pathname === '/api/auth/logout' && m === 'POST') {
    await signOut(auth);
    return { ok: true };
  }

  if (pathname === '/api/auth/me' && m === 'GET') {
    const session = await loadSessionForCurrentUser();
    if (!session) throw new ApiError('Session expirée.', 401);
    return {
      user: session.user,
      profile: session.profile,
      sessions: [
        {
          id: 1,
          user_agent: typeof navigator !== 'undefined' ? navigator.userAgent : 'Navigateur actuel',
          ip_address: 'Session Firebase Google',
          created_at: new Date().toISOString(),
          expires_at: new Date(Date.now() + 30 * 86400_000).toISOString(),
        },
      ],
    };
  }

  if (pathname === '/api/auth/verify-email' && m === 'POST') {
    const session = await loadSessionForCurrentUser();
    if (!session) throw new ApiError('Non connecté.', 401);
    return { verified: true, user: session.user };
  }

  if (pathname === '/api/auth/setup-space' && m === 'POST') {
    const uid = requireUid();
    const session = await loadSessionForCurrentUser();
    if (!session) throw new ApiError('Utilisateur introuvable.', 401);
    if (!session.user.hasPaidAccess) {
      throw new ApiError('Votre accès doit être activé avant de configurer votre espace.', 403);
    }

    const institutionName = clampStr(body.institution_name, 160);
    const country = clampStr(body.country || 'Sénégal', 80);
    const studyLevel = clampStr(body.study_level, 80);
    const fieldOfStudy = clampStr(body.field_of_study, 120);
    const specialty = clampStr(body.specialty, 120);
    const academicYear = clampStr(body.academic_year || '2026-2027', 32);

    if (institutionName.length < 2 || fieldOfStudy.length < 2) {
      throw new ApiError('Veuillez renseigner votre établissement et votre filière.', 400);
    }

    const profPath = `academicProfiles/${uid}`;
    const profPayload = {
      userId: uid,
      numericId: uidToNumericId(uid),
      institutionName,
      country,
      studyLevel,
      fieldOfStudy,
      specialty,
      currentAcademicYear: academicYear,
      avatarUrl: '',
      bio: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'academicProfiles', uid), profPayload);
    } catch (err) {
      wrapFirestoreError(err, OperationType.CREATE, profPath);
    }

    // Create initial academic year (and optional starter semester/UE/subjects/note sequentially so Master Gate passes)
    const yearId = generateNumericId();
    try {
      await setDoc(doc(db, 'academicYears', String(yearId)), {
        id: yearId,
        userId: uid,
        label: academicYear,
        startDate: '',
        endDate: '',
        isCurrent: 1,
        isArchived: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (body.seed_starter !== false) {
        const semId = generateNumericId();
        await setDoc(doc(db, 'semesters', String(semId)), {
          id: semId,
          userId: uid,
          academicYearId: yearId,
          name: 'Semestre 1',
          description: 'Semestre de démarrage',
          periodStart: '',
          periodEnd: '',
          isArchived: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const ue1Id = generateNumericId();
        await setDoc(doc(db, 'teachingUnits', String(ue1Id)), {
          id: ue1Id,
          userId: uid,
          semesterId: semId,
          code: 'UE1',
          title: 'Enseignements Fondamentaux',
          description: 'Unité principale du semestre',
          coefficient: 4,
          credits: 6,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const sub1Id = generateNumericId();
        await setDoc(doc(db, 'subjects', String(sub1Id)), {
          id: sub1Id,
          userId: uid,
          teachingUnitId: ue1Id,
          name: 'Méthodologie & Synthèse',
          code: 'MET101',
          description: 'Matière exemple pour organiser tes fiches et supports.',
          teacher: '',
          coefficient: 2,
          credits: 3,
          color: '#2563EB',
          icon: 'book',
          isFavorite: 1,
          isArchived: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const noteId = generateNumericId();
        const starterBlocks: NoteBlock[] = [
          { id: 'b1', type: 'h1', content: 'Bienvenue dans ton espace SORA' },
          {
            id: 'b2',
            type: 'paragraph',
            content: 'Utilise cette fiche pour structurer tes cours, résumés, exercices et rappels d’examen.',
          },
          { id: 'b3', type: 'todo', content: 'Importer mes premiers PDF de cours', checked: false },
        ];
        await setDoc(doc(db, 'notes', String(noteId)), {
          id: noteId,
          userId: uid,
          subjectId: sub1Id,
          title: 'Fiche de démarrage',
          contentJson: JSON.stringify(starterBlocks),
          plainText: blocksToPlainText(starterBlocks),
          category: 'Cours',
          isPinned: 1,
          isArchived: 0,
          version: 1,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      wrapFirestoreError(err, OperationType.CREATE, 'academicYears');
    }

    await logActivity('space_created', 'academic_profile', uidToNumericId(uid), `${institutionName} · ${fieldOfStudy}`, session.user.roleSlug);
    const updated = await loadSessionForCurrentUser();
    return {
      user: updated?.user ?? session.user,
      profile: updated?.profile ?? toAcademicProfile(profPayload),
    };
  }

  if (pathname === '/api/auth/profile' && m === 'PATCH') {
    const uid = requireUid();
    const userUpdates: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (typeof body.first_name === 'string' && body.first_name.trim()) {
      userUpdates.firstName = clampStr(body.first_name, 80);
    }
    if (typeof body.last_name === 'string' && body.last_name.trim()) {
      userUpdates.lastName = clampStr(body.last_name, 80);
    }
    if (body.theme_mode === 'light' || body.theme_mode === 'dark' || body.theme_mode === 'system') {
      userUpdates.themeMode = body.theme_mode;
    }
    if (typeof body.theme_accent === 'string' && body.theme_accent.trim()) {
      userUpdates.themeAccent = clampStr(body.theme_accent, 40);
    }
    if (body.notification_prefs && typeof body.notification_prefs === 'object') {
      const rawPrefs = body.notification_prefs as Record<string, unknown>;
      const cleanPrefs: Record<string, boolean> = { ...DEFAULT_NOTIFICATION_PREFS };
      for (const k of ['notes', 'documents', 'videos', 'admin', 'reminders']) {
        if (typeof rawPrefs[k] === 'boolean') cleanPrefs[k] = rawPrefs[k] as boolean;
      }
      userUpdates.notificationPrefs = cleanPrefs;
    }

    if (Object.keys(userUpdates).length > 1) {
      try {
        await updateDoc(doc(db, 'users', uid), userUpdates);
      } catch (err) {
        wrapFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
      }
    }

    const profUpdates: Record<string, unknown> = {};
    if (typeof body.institution_name === 'string' && body.institution_name.trim().length >= 2) {
      profUpdates.institutionName = clampStr(body.institution_name, 160);
    }
    if (typeof body.country === 'string' && body.country.trim().length >= 2) {
      profUpdates.country = clampStr(body.country, 80);
    }
    if (typeof body.study_level === 'string' && body.study_level.trim().length >= 2) {
      profUpdates.studyLevel = clampStr(body.study_level, 80);
    }
    if (typeof body.field_of_study === 'string' && body.field_of_study.trim().length >= 2) {
      profUpdates.fieldOfStudy = clampStr(body.field_of_study, 120);
    }
    if (typeof body.specialty === 'string') {
      profUpdates.specialty = clampStr(body.specialty, 120);
    }
    if (typeof body.current_academic_year === 'string' && body.current_academic_year.trim().length >= 4) {
      profUpdates.currentAcademicYear = clampStr(body.current_academic_year, 32);
    }
    if (typeof body.bio === 'string') {
      profUpdates.bio = clampStr(body.bio, 600);
    }

    if (Object.keys(profUpdates).length > 0) {
      profUpdates.updatedAt = serverTimestamp();
      try {
        await updateDoc(doc(db, 'academicProfiles', uid), profUpdates);
      } catch (err) {
        wrapFirestoreError(err, OperationType.UPDATE, `academicProfiles/${uid}`);
      }
    }

    const updated = await loadSessionForCurrentUser();
    if (!updated) throw new ApiError('Profil introuvable.', 404);
    return { user: updated.user, profile: updated.profile };
  }

  if (pathname.startsWith('/api/auth/sessions/') && m === 'DELETE') {
    return { ok: true };
  }

  if (pathname === '/api/auth/change-password' && m === 'POST') {
    throw new ApiError('La connexion s’effectue de manière sécurisée via votre compte Google.', 400);
  }

  // ---------- PAYMENTS ----------
  if (pathname === '/api/payments/me' && m === 'GET') {
    const uid = requireUid();
    const [session, pub, payDocs] = await Promise.all([
      loadSessionForCurrentUser(),
      getPublicConfigDoc(),
      listUserDocs('payments', uid, 30),
    ]);
    if (!session) throw new ApiError('Session introuvable.', 401);
    const payments = payDocs
      .map((d) => toPaymentRecord(d.data))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    return {
      user: session.user,
      config: buildPaymentConfig(pub.settings.subscription_amount_fcfa ?? 15000, pub.merchantName),
      payments,
    };
  }

  if (pathname === '/api/payments/submit' && m === 'POST') {
    const uid = requireUid();
    const [session, pub] = await Promise.all([loadSessionForCurrentUser(), getPublicConfigDoc()]);
    if (!session) throw new ApiError('Session introuvable.', 401);
    if (session.user.hasPaidAccess) {
      throw new ApiError('Votre accès SORA est déjà actif.', 400);
    }

    const provider: PaymentProvider = body.provider === 'orange_money' ? 'orange_money' : 'wave';
    const senderPhone = clampStr(body.sender_phone, 32);
    const payerName = clampStr(body.payer_name || `${session.user.firstName} ${session.user.lastName}`, 160);
    const transactionRef = clampStr(body.transaction_ref, 80).toUpperCase();

    if (senderPhone.length < 6) throw new ApiError('Numéro de téléphone invalide.', 400);
    if (transactionRef.length < 4) throw new ApiError('Référence de transaction invalide.', 400);

    const amountFcfa = pub.settings.subscription_amount_fcfa ?? 15000;
    const paymentId = generateNumericId();
    const paymentPayload = {
      id: paymentId,
      userId: uid,
      userNumericId: session.user.id,
      provider,
      amountFcfa,
      senderPhone,
      payerName,
      transactionRef,
      status: 'pending',
      adminNote: '',
      reviewedBy: '',
      reviewerEmail: '',
      reviewedAt: '',
      userFirstName: clampStr(session.user.firstName, 80),
      userLastName: clampStr(session.user.lastName, 80),
      userEmail: clampStr(session.user.email, 160),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'payments', String(paymentId)), paymentPayload);
      batch.update(doc(db, 'users', uid), {
        paymentStatus: 'pending',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      wrapFirestoreError(err, OperationType.WRITE, `payments/${paymentId}`);
    }

    await logActivity('payment_submitted', 'payment', paymentId, `${provider} · ${transactionRef}`, 'student');
    const [updatedSession, payDocs] = await Promise.all([
      loadSessionForCurrentUser(),
      listUserDocs('payments', uid, 30),
    ]);
    const payments = payDocs
      .map((d) => toPaymentRecord(d.data))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    return {
      payment: payments[0] ?? toPaymentRecord(paymentPayload),
      user: updatedSession?.user ?? { ...session.user, paymentStatus: 'pending' },
      payments,
    };
  }

  // ---------- STUDENT DASHBOARD ----------
  if (pathname === '/api/dashboard' && m === 'GET') {
    const uid = requireUid();
    const [session, pub, yearsD, semsD, unitsD, subsD, notesD, docsD, vidsD, linksD] = await Promise.all([
      loadSessionForCurrentUser(),
      getPublicConfigDoc(),
      listUserDocs('academicYears', uid, 50),
      listUserDocs('semesters', uid, 100),
      listUserDocs('teachingUnits', uid, 200),
      listUserDocs('subjects', uid, 300),
      listUserDocs('notes', uid, 300),
      listUserDocs('documents', uid, 300),
      listUserDocs('videos', uid, 200),
      listUserDocs('links', uid, 200),
    ]);
    if (!session) throw new ApiError('Session introuvable.', 401);

    const years = yearsD.map((d) => toAcademicYear(d.data));
    const sems = semsD.map((d) => toSemester(d.data));
    const units = unitsD.map((d) => toTeachingUnit(d.data));
    const notes = notesD.map((d) => toNote(d.data));
    const docs = docsD.map((d) => toDocument(d.data));
    const vids = vidsD.map((d) => toVideo(d.data));
    const links = linksD.map((d) => toSavedLink(d.data));

    const yearMap = new Map(years.map((y) => [y.id, y]));
    const semMap = new Map(sems.map((s) => [s.id, s]));
    const unitMap = new Map(units.map((u) => [u.id, u]));

    const subjects = subsD
      .map((d) => {
        const sub = toSubject(d.data);
        const tu = unitMap.get(sub.teaching_unit_id);
        const sem = tu ? semMap.get(tu.semester_id) : undefined;
        const yr = sem ? yearMap.get(sem.academic_year_id) : undefined;
        return {
          ...sub,
          tu_code: tu?.code || '',
          tu_title: tu?.title || '',
          semester_name: sem?.name || '',
          academic_year_label: yr?.label || '',
          notes_count: notes.filter((n) => n.subject_id === sub.id && n.is_archived === 0).length,
          documents_count: docs.filter((docItem) => docItem.subject_id === sub.id).length,
          docs_count: docs.filter((docItem) => docItem.subject_id === sub.id).length,
          videos_count: vids.filter((v) => v.subject_id === sub.id).length,
          links_count: links.filter((l) => l.subject_id === sub.id).length,
        };
      })
      .filter((s) => s.is_archived === 0);

    const usedBytes =
      docs.reduce((sum, item) => sum + item.size_bytes, 0) +
      vids.reduce((sum, item) => sum + item.size_bytes, 0);

    let quotaMb = 500;
    try {
      const uSnap = await getDoc(doc(db, 'users', uid));
      if (uSnap.exists() && typeof uSnap.data().storageQuotaMb === 'number') {
        quotaMb = uSnap.data().storageQuotaMb;
      }
    } catch {
      // default 500MB
    }

    return {
      profile: session.profile,
      counts: {
        years: years.filter((y) => y.is_archived === 0).length,
        semesters: sems.filter((s) => s.is_archived === 0).length,
        teaching_units: units.length,
        subjects: subjects.length,
        notes: notes.filter((n) => n.is_archived === 0).length,
        documents: docs.length,
        videos: vids.length,
        links: links.length,
      },
      favoriteSubjects: subjects.filter((s) => s.is_favorite === 1).slice(0, 6),
      recentSubjects: [...subjects].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 6),
      recentActivities: [],
      quota: { quota_bytes: quotaMb * 1024 * 1024, used_bytes: usedBytes },
      announcement: pub.settings.general_announcement || '',
    };
  }

  // ---------- ACADEMICS TREE & CRUD ----------
  if (pathname === '/api/academics/tree' && m === 'GET') {
    const uid = requireUid();
    const showArchived = searchParams.get('archived') === 'true';
    const [yearsD, semsD, unitsD, subsD, notesD, docsD, vidsD, linksD] = await Promise.all([
      listUserDocs('academicYears', uid, 50),
      listUserDocs('semesters', uid, 100),
      listUserDocs('teachingUnits', uid, 200),
      listUserDocs('subjects', uid, 300),
      listUserDocs('notes', uid, 300),
      listUserDocs('documents', uid, 300),
      listUserDocs('videos', uid, 200),
      listUserDocs('links', uid, 200),
    ]);

    const years = yearsD
      .map((d) => toAcademicYear(d.data))
      .filter((y) => showArchived || y.is_archived === 0)
      .sort((a, b) => b.is_current - a.is_current || b.created_at.localeCompare(a.created_at));
    const semesters = semsD
      .map((d) => toSemester(d.data))
      .filter((s) => showArchived || s.is_archived === 0)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    const teachingUnits = unitsD
      .map((d) => toTeachingUnit(d.data))
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    const notes = notesD.map((d) => toNote(d.data));
    const docs = docsD.map((d) => toDocument(d.data));
    const vids = vidsD.map((d) => toVideo(d.data));
    const links = linksD.map((d) => toSavedLink(d.data));
    const semMap = new Map(semesters.map((s) => [s.id, s]));
    const unitMap = new Map(teachingUnits.map((u) => [u.id, u]));

    const subjects = subsD
      .map((d) => {
        const sub = toSubject(d.data);
        const tu = unitMap.get(sub.teaching_unit_id);
        const sem = tu ? semMap.get(tu.semester_id) : undefined;
        return {
          ...sub,
          tu_code: tu?.code || '',
          tu_title: tu?.title || '',
          semester_name: sem?.name || '',
          notes_count: notes.filter((n) => n.subject_id === sub.id && n.is_archived === 0).length,
          documents_count: docs.filter((x) => x.subject_id === sub.id).length,
          docs_count: docs.filter((x) => x.subject_id === sub.id).length,
          videos_count: vids.filter((x) => x.subject_id === sub.id).length,
          links_count: links.filter((x) => x.subject_id === sub.id).length,
        };
      })
      .filter((s) => showArchived || s.is_archived === 0);

    return { years, semesters, teachingUnits, subjects };
  }

  if (pathname === '/api/academics/years' && m === 'POST') {
    const uid = requireUid();
    const id = generateNumericId();
    const label = clampStr(body.label, 60);
    if (label.length < 2) throw new ApiError('Libellé d’année requis.', 400);
    const payload = {
      id,
      userId: uid,
      label,
      startDate: clampStr(body.start_date, 32),
      endDate: clampStr(body.end_date, 32),
      isCurrent: body.is_current ? 1 : 0,
      isArchived: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'academicYears', String(id)), payload);
    } catch (err) {
      wrapFirestoreError(err, OperationType.CREATE, `academicYears/${id}`);
    }
    return toAcademicYear(payload);
  }

  const yearMatch = pathname.match(/^\/api\/academics\/years\/(\d+)$/);
  if (yearMatch) {
    const id = yearMatch[1];
    if (m === 'PATCH') {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (typeof body.label === 'string') updates.label = clampStr(body.label, 60);
      if (typeof body.start_date === 'string') updates.startDate = clampStr(body.start_date, 32);
      if (typeof body.end_date === 'string') updates.endDate = clampStr(body.end_date, 32);
      if (body.is_current !== undefined) updates.isCurrent = body.is_current ? 1 : 0;
      if (body.is_archived !== undefined) updates.isArchived = body.is_archived ? 1 : 0;
      try {
        await updateDoc(doc(db, 'academicYears', id), updates);
      } catch (err) {
        wrapFirestoreError(err, OperationType.UPDATE, `academicYears/${id}`);
      }
      return { ok: true };
    }
    if (m === 'DELETE') {
      try {
        await deleteDoc(doc(db, 'academicYears', id));
      } catch (err) {
        wrapFirestoreError(err, OperationType.DELETE, `academicYears/${id}`);
      }
      return { ok: true };
    }
  }

  if (pathname === '/api/academics/semesters' && m === 'POST') {
    const uid = requireUid();
    const id = generateNumericId();
    const academicYearId = Number(body.academic_year_id);
    const name = clampStr(body.name, 100);
    if (!academicYearId || !name) throw new ApiError('Année et nom du semestre requis.', 400);
    const payload = {
      id,
      userId: uid,
      academicYearId,
      name,
      description: clampStr(body.description, 500),
      periodStart: clampStr(body.period_start, 32),
      periodEnd: clampStr(body.period_end, 32),
      isArchived: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'semesters', String(id)), payload);
    } catch (err) {
      wrapFirestoreError(err, OperationType.CREATE, `semesters/${id}`);
    }
    return toSemester(payload);
  }

  const semMatch = pathname.match(/^\/api\/academics\/semesters\/(\d+)$/);
  if (semMatch) {
    const id = semMatch[1];
    if (m === 'PATCH') {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (typeof body.name === 'string') updates.name = clampStr(body.name, 100);
      if (typeof body.description === 'string') updates.description = clampStr(body.description, 500);
      if (typeof body.period_start === 'string') updates.periodStart = clampStr(body.period_start, 32);
      if (typeof body.period_end === 'string') updates.periodEnd = clampStr(body.period_end, 32);
      if (body.is_archived !== undefined) updates.isArchived = body.is_archived ? 1 : 0;
      try {
        await updateDoc(doc(db, 'semesters', id), updates);
      } catch (err) {
        wrapFirestoreError(err, OperationType.UPDATE, `semesters/${id}`);
      }
      return { ok: true };
    }
    if (m === 'DELETE') {
      try {
        await deleteDoc(doc(db, 'semesters', id));
      } catch (err) {
        wrapFirestoreError(err, OperationType.DELETE, `semesters/${id}`);
      }
      return { ok: true };
    }
  }

  if (pathname === '/api/academics/units' && m === 'POST') {
    const uid = requireUid();
    const id = generateNumericId();
    const semesterId = Number(body.semester_id);
    const title = clampStr(body.title, 140);
    if (!semesterId || !title) throw new ApiError('Semestre et intitulé UE requis.', 400);
    const payload = {
      id,
      userId: uid,
      semesterId,
      code: clampStr(body.code, 32),
      title,
      description: clampStr(body.description, 500),
      coefficient: Math.max(0, Math.min(100, Number(body.coefficient) || 0)),
      credits: Math.max(0, Math.min(100, Number(body.credits) || 0)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'teachingUnits', String(id)), payload);
    } catch (err) {
      wrapFirestoreError(err, OperationType.CREATE, `teachingUnits/${id}`);
    }
    return toTeachingUnit(payload);
  }

  const unitMatch = pathname.match(/^\/api\/academics\/units\/(\d+)$/);
  if (unitMatch) {
    const id = unitMatch[1];
    if (m === 'PATCH') {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (typeof body.code === 'string') updates.code = clampStr(body.code, 32);
      if (typeof body.title === 'string') updates.title = clampStr(body.title, 140);
      if (typeof body.description === 'string') updates.description = clampStr(body.description, 500);
      if (body.coefficient !== undefined) updates.coefficient = Math.max(0, Math.min(100, Number(body.coefficient) || 0));
      if (body.credits !== undefined) updates.credits = Math.max(0, Math.min(100, Number(body.credits) || 0));
      try {
        await updateDoc(doc(db, 'teachingUnits', id), updates);
      } catch (err) {
        wrapFirestoreError(err, OperationType.UPDATE, `teachingUnits/${id}`);
      }
      return { ok: true };
    }
    if (m === 'DELETE') {
      try {
        await deleteDoc(doc(db, 'teachingUnits', id));
      } catch (err) {
        wrapFirestoreError(err, OperationType.DELETE, `teachingUnits/${id}`);
      }
      return { ok: true };
    }
  }

  if (pathname === '/api/academics/subjects' && m === 'POST') {
    const uid = requireUid();
    const id = generateNumericId();
    const teachingUnitId = Number(body.teaching_unit_id);
    const name = clampStr(body.name, 140);
    if (!teachingUnitId || !name) throw new ApiError('UE et nom de matière requis.', 400);
    const payload = {
      id,
      userId: uid,
      teachingUnitId,
      name,
      code: clampStr(body.code, 32),
      description: clampStr(body.description, 600),
      teacher: clampStr(body.teacher, 120),
      coefficient: Math.max(0, Math.min(100, Number(body.coefficient) || 0)),
      credits: Math.max(0, Math.min(100, Number(body.credits) || 0)),
      color: clampStr(body.color || '#2563EB', 20) || '#2563EB',
      icon: clampStr(body.icon || 'book', 40) || 'book',
      isFavorite: 0,
      isArchived: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'subjects', String(id)), payload);
    } catch (err) {
      wrapFirestoreError(err, OperationType.CREATE, `subjects/${id}`);
    }
    return toSubject(payload);
  }

  // ---------- SUBJECT WORKSPACE ----------
  const subDetailMatch = pathname.match(/^\/api\/subjects\/(\d+)$/);
  if (subDetailMatch) {
    const uid = requireUid();
    const subId = Number(subDetailMatch[1]);
    if (m === 'GET') {
      let snap;
      try {
        snap = await getDoc(doc(db, 'subjects', String(subId)));
      } catch (err) {
        wrapFirestoreError(err, OperationType.GET, `subjects/${subId}`);
      }
      if (!snap.exists()) throw new ApiError('Matière introuvable.', 404);
      const sub = toSubject(snap.data());
      const [notesD, docsD, vidsD, linksD, unitsD, semsD] = await Promise.all([
        listUserDocs('notes', uid, 200),
        listUserDocs('documents', uid, 200),
        listUserDocs('videos', uid, 100),
        listUserDocs('links', uid, 100),
        listUserDocs('teachingUnits', uid, 200),
        listUserDocs('semesters', uid, 100),
      ]);
      const tu = unitsD.map((d) => toTeachingUnit(d.data)).find((u) => u.id === sub.teaching_unit_id);
      const sem = tu ? semsD.map((d) => toSemester(d.data)).find((s) => s.id === tu.semester_id) : undefined;
      const subNotes = notesD.map((d) => toNote(d.data)).filter((n) => n.subject_id === subId && n.is_archived === 0);
      const subDocs = docsD.map((d) => toDocument(d.data)).filter((x) => x.subject_id === subId);
      const subVids = vidsD.map((d) => toVideo(d.data)).filter((x) => x.subject_id === subId);
      const subLinks = linksD.map((d) => toSavedLink(d.data)).filter((x) => x.subject_id === subId);
      return {
        subject: {
          ...sub,
          tu_code: tu?.code || '',
          tu_title: tu?.title || '',
          semester_name: sem?.name || '',
        },
        stats: {
          notes: subNotes.length,
          documents: subDocs.length,
          videos: subVids.length,
          links: subLinks.length,
          storage_bytes:
            subDocs.reduce((s, d) => s + d.size_bytes, 0) + subVids.reduce((s, v) => s + v.size_bytes, 0),
        },
        recentActivity: [],
      };
    }
    if (m === 'PATCH') {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (typeof body.name === 'string') updates.name = clampStr(body.name, 140);
      if (typeof body.code === 'string') updates.code = clampStr(body.code, 32);
      if (typeof body.description === 'string') updates.description = clampStr(body.description, 600);
      if (typeof body.teacher === 'string') updates.teacher = clampStr(body.teacher, 120);
      if (body.coefficient !== undefined) updates.coefficient = Math.max(0, Math.min(100, Number(body.coefficient) || 0));
      if (body.credits !== undefined) updates.credits = Math.max(0, Math.min(100, Number(body.credits) || 0));
      if (typeof body.color === 'string') updates.color = clampStr(body.color, 20);
      if (body.is_favorite !== undefined) updates.isFavorite = body.is_favorite ? 1 : 0;
      if (body.is_archived !== undefined) updates.isArchived = body.is_archived ? 1 : 0;
      try {
        await updateDoc(doc(db, 'subjects', String(subId)), updates);
      } catch (err) {
        wrapFirestoreError(err, OperationType.UPDATE, `subjects/${subId}`);
      }
      return { ok: true };
    }
    if (m === 'DELETE') {
      try {
        await deleteDoc(doc(db, 'subjects', String(subId)));
      } catch (err) {
        wrapFirestoreError(err, OperationType.DELETE, `subjects/${subId}`);
      }
      return { ok: true };
    }
  }

  // ---------- NOTES ----------
  const subNotesMatch = pathname.match(/^\/api\/subjects\/(\d+)\/notes$/);
  if (subNotesMatch) {
    const uid = requireUid();
    const subjectId = Number(subNotesMatch[1]);
    if (m === 'GET') {
      const showArchived = searchParams.get('archived') === 'true';
      const all = await listUserDocs('notes', uid, 300);
      return all
        .map((d) => toNote(d.data))
        .filter((n) => n.subject_id === subjectId && (showArchived ? n.is_archived === 1 : n.is_archived === 0))
        .sort((a, b) => b.is_pinned - a.is_pinned || b.updated_at.localeCompare(a.updated_at));
    }
    if (m === 'POST') {
      const id = generateNumericId();
      const blocks = Array.isArray(body.blocks) ? body.blocks : [{ id: 'b1', type: 'paragraph', content: '' }];
      const payload = {
        id,
        userId: uid,
        subjectId,
        title: clampStr(body.title || 'Nouvelle note', 200) || 'Nouvelle note',
        contentJson: clampStr(JSON.stringify(blocks), 200000),
        plainText: clampStr(blocksToPlainText(blocks), 120000),
        category: clampStr(body.category || 'Cours', 60) || 'Cours',
        isPinned: 0,
        isArchived: 0,
        version: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(doc(db, 'notes', String(id)), payload);
      } catch (err) {
        wrapFirestoreError(err, OperationType.CREATE, `notes/${id}`);
      }
      return toNote(payload);
    }
  }

  const noteMatch = pathname.match(/^\/api\/notes\/(\d+)$/);
  if (noteMatch) {
    const id = noteMatch[1];
    if (m === 'PATCH') {
      const ref = doc(db, 'notes', id);
      let existingSnap;
      try {
        existingSnap = await getDoc(ref);
      } catch (err) {
        wrapFirestoreError(err, OperationType.GET, `notes/${id}`);
      }
      if (!existingSnap.exists()) throw new ApiError('Note introuvable.', 404);
      const curr = existingSnap.data();
      const updates: Record<string, unknown> = {
        version: (Number(curr.version) || 1) + 1,
        updatedAt: serverTimestamp(),
      };
      if (typeof body.title === 'string') updates.title = clampStr(body.title, 200) || 'Sans titre';
      if (typeof body.category === 'string') updates.category = clampStr(body.category, 60) || 'Cours';
      if (Array.isArray(body.blocks)) {
        updates.contentJson = clampStr(JSON.stringify(body.blocks), 200000);
        updates.plainText = clampStr(blocksToPlainText(body.blocks), 120000);
      }
      if (body.is_pinned !== undefined) updates.isPinned = body.is_pinned ? 1 : 0;
      if (body.is_archived !== undefined) updates.isArchived = body.is_archived ? 1 : 0;
      try {
        await updateDoc(ref, updates);
      } catch (err) {
        wrapFirestoreError(err, OperationType.UPDATE, `notes/${id}`);
      }
      return toNote({ ...curr, ...updates, updatedAt: new Date().toISOString() });
    }
    if (m === 'DELETE') {
      try {
        await deleteDoc(doc(db, 'notes', id));
      } catch (err) {
        wrapFirestoreError(err, OperationType.DELETE, `notes/${id}`);
      }
      return { ok: true };
    }
  }

  // ---------- FOLDERS & DOCUMENTS ----------
  const subFoldersMatch = pathname.match(/^\/api\/subjects\/(\d+)\/folders$/);
  if (subFoldersMatch && m === 'POST') {
    const uid = requireUid();
    const subjectId = Number(subFoldersMatch[1]);
    const id = generateNumericId();
    const name = clampStr(body.name, 100);
    if (!name) throw new ApiError('Nom de dossier requis.', 400);
    const payload = {
      id,
      userId: uid,
      subjectId,
      name,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'folders', String(id)), payload);
    } catch (err) {
      wrapFirestoreError(err, OperationType.CREATE, `folders/${id}`);
    }
    return toFolder(payload);
  }

  const folderMatch = pathname.match(/^\/api\/folders\/(\d+)$/);
  if (folderMatch && m === 'DELETE') {
    try {
      await deleteDoc(doc(db, 'folders', folderMatch[1]));
    } catch (err) {
      wrapFirestoreError(err, OperationType.DELETE, `folders/${folderMatch[1]}`);
    }
    return { ok: true };
  }

  const subDocsMatch = pathname.match(/^\/api\/subjects\/(\d+)\/documents$/);
  if (subDocsMatch) {
    const uid = requireUid();
    const subjectId = Number(subDocsMatch[1]);
    if (m === 'GET') {
      const [foldersD, docsD] = await Promise.all([
        listUserDocs('folders', uid, 100),
        listUserDocs('documents', uid, 300),
      ]);
      return {
        folders: foldersD.map((d) => toFolder(d.data)).filter((f) => f.subject_id === subjectId),
        documents: docsD
          .map((d) => toDocument(d.data))
          .filter((x) => x.subject_id === subjectId)
          .sort((a, b) => b.is_important - a.is_important || b.created_at.localeCompare(a.created_at)),
      };
    }
    if (m === 'POST' && rawBody instanceof FormData) {
      const file = rawBody.get('file');
      if (!(file instanceof File)) throw new ApiError('Fichier requis.', 400);
      const id = generateNumericId();
      const originalName = clampStr(file.name, 200) || 'document';
      const ext = originalName.includes('.') ? originalName.split('.').pop()!.toLowerCase().slice(0, 20) : '';
      const displayName = clampStr(rawBody.get('display_name') || originalName, 200) || originalName;
      const description = clampStr(rawBody.get('description') || '', 500);
      const folderIdRaw = Number(rawBody.get('folder_id') || 0);

      await saveMediaBlob(`doc:${id}`, file);
      const payload = {
        id,
        userId: uid,
        subjectId,
        folderId: Number.isFinite(folderIdRaw) && folderIdRaw > 0 ? folderIdRaw : 0,
        originalName,
        displayName,
        mimeType: clampStr(file.type || 'application/octet-stream', 120),
        extension: ext,
        sizeBytes: Math.max(0, Math.floor(file.size)),
        description,
        isImportant: 0,
        isFlagged: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(doc(db, 'documents', String(id)), payload);
      } catch (err) {
        wrapFirestoreError(err, OperationType.CREATE, `documents/${id}`);
      }
      return toDocument(payload);
    }
  }

  const docMatch = pathname.match(/^\/api\/documents\/(\d+)$/);
  if (docMatch) {
    const id = docMatch[1];
    if (m === 'PATCH') {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (typeof body.display_name === 'string') updates.displayName = clampStr(body.display_name, 200);
      if (typeof body.description === 'string') updates.description = clampStr(body.description, 500);
      if (body.folder_id !== undefined) updates.folderId = Number(body.folder_id) || 0;
      if (body.is_important !== undefined) updates.isImportant = body.is_important ? 1 : 0;
      try {
        await updateDoc(doc(db, 'documents', id), updates);
      } catch (err) {
        wrapFirestoreError(err, OperationType.UPDATE, `documents/${id}`);
      }
      return { ok: true };
    }
    if (m === 'DELETE') {
      await deleteMediaBlob(`doc:${id}`).catch(() => undefined);
      try {
        await deleteDoc(doc(db, 'documents', id));
      } catch (err) {
        wrapFirestoreError(err, OperationType.DELETE, `documents/${id}`);
      }
      return { ok: true };
    }
  }

  // ---------- VIDEOS ----------
  const subVidsMatch = pathname.match(/^\/api\/subjects\/(\d+)\/videos$/);
  if (subVidsMatch) {
    const uid = requireUid();
    const subjectId = Number(subVidsMatch[1]);
    if (m === 'GET') {
      const all = await listUserDocs('videos', uid, 200);
      return all
        .map((d) => toVideo(d.data))
        .filter((v) => v.subject_id === subjectId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    }
    if (m === 'POST') {
      const id = generateNumericId();
      let payload: Record<string, unknown>;
      if (rawBody instanceof FormData) {
        const file = rawBody.get('file');
        if (!(file instanceof File)) throw new ApiError('Fichier vidéo requis.', 400);
        await saveMediaBlob(`video:${id}`, file);
        payload = {
          id,
          userId: uid,
          subjectId,
          title: clampStr(rawBody.get('title') || file.name, 180) || 'Vidéo',
          description: clampStr(rawBody.get('description') || '', 600),
          sourceType: 'upload',
          url: '',
          platform: 'Upload local',
          thumbnailUrl: '',
          category: clampStr(rawBody.get('category') || 'Cours', 60) || 'Cours',
          sizeBytes: Math.max(0, Math.floor(file.size)),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
      } else {
        const url = clampStr(body.url, 1000);
        const { platform, thumbnailUrl } = detectVideoPlatform(url);
        payload = {
          id,
          userId: uid,
          subjectId,
          title: clampStr(body.title, 180) || 'Vidéo',
          description: clampStr(body.description, 600),
          sourceType: 'url',
          url,
          platform,
          thumbnailUrl,
          category: clampStr(body.category || 'Cours', 60) || 'Cours',
          sizeBytes: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
      }
      try {
        await setDoc(doc(db, 'videos', String(id)), payload);
      } catch (err) {
        wrapFirestoreError(err, OperationType.CREATE, `videos/${id}`);
      }
      return toVideo(payload);
    }
  }

  const vidMatch = pathname.match(/^\/api\/videos\/(\d+)$/);
  if (vidMatch && m === 'DELETE') {
    await deleteMediaBlob(`video:${vidMatch[1]}`).catch(() => undefined);
    try {
      await deleteDoc(doc(db, 'videos', vidMatch[1]));
    } catch (err) {
      wrapFirestoreError(err, OperationType.DELETE, `videos/${vidMatch[1]}`);
    }
    return { ok: true };
  }

  // ---------- LINKS ----------
  const subLinksMatch = pathname.match(/^\/api\/subjects\/(\d+)\/links$/);
  if (subLinksMatch) {
    const uid = requireUid();
    const subjectId = Number(subLinksMatch[1]);
    if (m === 'GET') {
      const all = await listUserDocs('links', uid, 200);
      return all
        .map((d) => toSavedLink(d.data))
        .filter((l) => l.subject_id === subjectId)
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    }
    if (m === 'POST') {
      const id = generateNumericId();
      const url = clampStr(body.url, 1000);
      if (url.length < 4) throw new ApiError('URL invalide.', 400);
      const payload = {
        id,
        userId: uid,
        subjectId,
        title: clampStr(body.title, 180) || 'Lien',
        url,
        description: clampStr(body.description, 600),
        category: clampStr(body.category || 'Ressource', 60) || 'Ressource',
        domain: clampStr(extractDomain(url), 120),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(doc(db, 'links', String(id)), payload);
      } catch (err) {
        wrapFirestoreError(err, OperationType.CREATE, `links/${id}`);
      }
      return toSavedLink(payload);
    }
  }

  const linkMatch = pathname.match(/^\/api\/links\/(\d+)$/);
  if (linkMatch) {
    const id = linkMatch[1];
    if (m === 'PATCH') {
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (typeof body.title === 'string') updates.title = clampStr(body.title, 180);
      if (typeof body.url === 'string') {
        const u = clampStr(body.url, 1000);
        updates.url = u;
        updates.domain = clampStr(extractDomain(u), 120);
      }
      if (typeof body.description === 'string') updates.description = clampStr(body.description, 600);
      if (typeof body.category === 'string') updates.category = clampStr(body.category, 60);
      try {
        await updateDoc(doc(db, 'links', id), updates);
      } catch (err) {
        wrapFirestoreError(err, OperationType.UPDATE, `links/${id}`);
      }
      return { ok: true };
    }
    if (m === 'DELETE') {
      try {
        await deleteDoc(doc(db, 'links', id));
      } catch (err) {
        wrapFirestoreError(err, OperationType.DELETE, `links/${id}`);
      }
      return { ok: true };
    }
  }

  // ---------- FAVORITES ----------
  if (pathname === '/api/favorites' && m === 'GET') {
    const uid = requireUid();
    const [subsD, notesD, docsD, unitsD, semsD] = await Promise.all([
      listUserDocs('subjects', uid, 300),
      listUserDocs('notes', uid, 300),
      listUserDocs('documents', uid, 300),
      listUserDocs('teachingUnits', uid, 200),
      listUserDocs('semesters', uid, 100),
    ]);
    const units = new Map(unitsD.map((d) => { const u = toTeachingUnit(d.data); return [u.id, u]; }));
    const sems = new Map(semsD.map((d) => { const s = toSemester(d.data); return [s.id, s]; }));
    const allSubs = subsD.map((d) => {
      const sub = toSubject(d.data);
      const tu = units.get(sub.teaching_unit_id);
      const sem = tu ? sems.get(tu.semester_id) : undefined;
      return { ...sub, tu_code: tu?.code || '', semester_name: sem?.name || '' };
    });
    const subMap = new Map(allSubs.map((s) => [s.id, s]));

    return {
      subjects: allSubs.filter((s) => s.is_favorite === 1 && s.is_archived === 0),
      pinnedNotes: notesD
        .map((d) => toNote(d.data))
        .filter((n) => n.is_pinned === 1 && n.is_archived === 0)
        .map((n) => ({
          ...n,
          subject_name: subMap.get(n.subject_id)?.name || 'Matière',
          subject_color: subMap.get(n.subject_id)?.color || '#2563EB',
        })),
      importantDocuments: docsD
        .map((d) => toDocument(d.data))
        .filter((x) => x.is_important === 1)
        .map((x) => ({
          ...x,
          subject_name: subMap.get(x.subject_id)?.name || 'Matière',
        })),
    };
  }

  // ---------- GLOBAL SEARCH ----------
  if (pathname === '/api/search' && m === 'GET') {
    const uid = requireUid();
    const qStr = (searchParams.get('q') || '').trim().toLowerCase();
    if (!qStr) {
      return { semesters: [], units: [], subjects: [], notes: [], documents: [], videos: [], links: [] };
    }
    const [semsD, unitsD, subsD, notesD, docsD, vidsD, linksD] = await Promise.all([
      listUserDocs('semesters', uid, 100),
      listUserDocs('teachingUnits', uid, 200),
      listUserDocs('subjects', uid, 300),
      listUserDocs('notes', uid, 300),
      listUserDocs('documents', uid, 300),
      listUserDocs('videos', uid, 200),
      listUserDocs('links', uid, 200),
    ]);
    const sems = semsD.map((d) => toSemester(d.data));
    const units = unitsD.map((d) => toTeachingUnit(d.data));
    const subs = subsD.map((d) => toSubject(d.data));
    const semMap = new Map(sems.map((s) => [s.id, s]));
    const unitMap = new Map(units.map((u) => [u.id, u]));
    const subMap = new Map(subs.map((s) => [s.id, s]));

    return {
      semesters: sems.filter((s) => `${s.name} ${s.description}`.toLowerCase().includes(qStr)),
      units: units.filter((u) => `${u.code} ${u.title} ${u.description}`.toLowerCase().includes(qStr)),
      subjects: subs
        .filter((s) => `${s.name} ${s.code} ${s.teacher} ${s.description}`.toLowerCase().includes(qStr))
        .map((s) => ({
          ...s,
          semester_name: semMap.get(unitMap.get(s.teaching_unit_id)?.semester_id || 0)?.name || '',
        })),
      notes: notesD
        .map((d) => toNote(d.data))
        .filter((n) => `${n.title} ${n.plain_text} ${n.category}`.toLowerCase().includes(qStr))
        .map((n) => ({ ...n, subject_name: subMap.get(n.subject_id)?.name || '' })),
      documents: docsD
        .map((d) => toDocument(d.data))
        .filter((x) => `${x.display_name} ${x.description} ${x.extension}`.toLowerCase().includes(qStr))
        .map((x) => ({ ...x, subject_name: subMap.get(x.subject_id)?.name || '' })),
      videos: vidsD
        .map((d) => toVideo(d.data))
        .filter((v) => `${v.title} ${v.description} ${v.platform}`.toLowerCase().includes(qStr))
        .map((v) => ({ ...v, subject_name: subMap.get(v.subject_id)?.name || '' })),
      links: linksD
        .map((d) => toSavedLink(d.data))
        .filter((l) => `${l.title} ${l.url} ${l.description} ${l.domain}`.toLowerCase().includes(qStr))
        .map((l) => ({ ...l, subject_name: subMap.get(l.subject_id)?.name || '' })),
    };
  }

  // ---------- NOTIFICATIONS ----------
  if (pathname === '/api/notifications' && m === 'GET') {
    const uid = requireUid();
    const all = await listUserDocs('notifications', uid, 100);
    const items = all.map((d) => toNotification(d.data)).sort((a, b) => b.created_at.localeCompare(a.created_at));
    return {
      items,
      unreadCount: items.filter((n) => n.is_read === 0).length,
    };
  }

  const notifReadMatch = pathname.match(/^\/api\/notifications\/(\d+)\/read$/);
  if (notifReadMatch && m === 'PATCH') {
    try {
      await updateDoc(doc(db, 'notifications', notifReadMatch[1]), {
        isRead: 1,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      wrapFirestoreError(err, OperationType.UPDATE, `notifications/${notifReadMatch[1]}`);
    }
    return { ok: true };
  }

  if (pathname === '/api/notifications/read-all' && m === 'POST') {
    const uid = requireUid();
    const all = await listUserDocs('notifications', uid, 100);
    const unread = all.filter((d) => Number(d.data.isRead) === 0);
    if (unread.length > 0) {
      const batch = writeBatch(db);
      for (const item of unread) {
        batch.update(doc(db, 'notifications', item.docId), { isRead: 1, updatedAt: serverTimestamp() });
      }
      try {
        await batch.commit();
      } catch (err) {
        wrapFirestoreError(err, OperationType.UPDATE, 'notifications');
      }
    }
    return { ok: true };
  }

  if (pathname === '/api/notifications/push-subscription' && m === 'POST') {
    const uid = requireUid();
    await createNotificationDoc(uid, 'system', 'Notifications activées', 'Vos préférences de rappel SORA sont enregistrées.', '/app/notifications');
    return { ok: true };
  }

  throw new ApiError(`Route non prise en charge (${m} ${pathname}).`, 404);
}
