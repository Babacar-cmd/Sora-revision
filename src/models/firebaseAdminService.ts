import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, OperationType } from '../firebase';
import {
  ApiError,
  buildPaymentConfig,
  clampStr,
  createNotificationDoc,
  DEFAULT_ADMIN_CONFIG,
  DEFAULT_INSTITUTIONS,
  DEFAULT_PUBLIC_CONFIG,
  getPublicConfigDoc,
  logActivity,
  requireUid,
  toActivityLog,
  toDocument,
  toIsoString,
  toPaymentRecord,
  uidToNumericId,
  wrapFirestoreError,
} from './firebaseHelpers';

function parseBody(body?: BodyInit | null): Record<string, unknown> {
  if (!body || typeof body !== 'string') return {};
  try {
    return JSON.parse(body) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function listAllBounded(colName: string, maxItems = 300) {
  try {
    const snap = await getDocs(query(collection(db, colName), limit(maxItems)));
    return snap.docs.map((d) => ({ docId: d.id, data: d.data() }));
  } catch (err) {
    wrapFirestoreError(err, OperationType.LIST, colName);
  }
}

async function getAdminConfigDoc() {
  try {
    const snap = await getDoc(doc(db, 'adminConfig', 'settings'));
    const raw = snap.exists() ? snap.data() : {};
    return {
      paymentPhoneNumber: String(raw.paymentPhoneNumber || DEFAULT_ADMIN_CONFIG.paymentPhoneNumber),
      defaultQuotaMb: Number(raw.defaultQuotaMb ?? DEFAULT_ADMIN_CONFIG.defaultQuotaMb),
    };
  } catch (err) {
    wrapFirestoreError(err, OperationType.GET, 'adminConfig/settings');
  }
}

export async function handleAdminApi(
  pathname: string,
  searchParams: URLSearchParams,
  method: string,
  rawBody?: BodyInit | null
): Promise<unknown> {
  const adminUid = requireUid();
  const m = method.toUpperCase();
  const body = parseBody(rawBody);

  // ---------- OVERVIEW ----------
  if (pathname === '/api/admin/overview' && m === 'GET') {
    const [usersD, profsD, paysD, semsD, unitsD, subsD, notesD, docsD, vidsD, linksD, logsD] = await Promise.all([
      listAllBounded('users', 300),
      listAllBounded('academicProfiles', 300),
      listAllBounded('payments', 300),
      listAllBounded('semesters', 300),
      listAllBounded('teachingUnits', 300),
      listAllBounded('subjects', 300),
      listAllBounded('notes', 300),
      listAllBounded('documents', 300),
      listAllBounded('videos', 200),
      listAllBounded('links', 200),
      listAllBounded('activityLogs', 200),
    ]);

    const approvedPayments = paysD.filter((p) => p.data.status === 'approved');
    const pendingPayments = paysD.filter((p) => p.data.status === 'pending');
    const totalRevenue = approvedPayments.reduce((s, p) => s + (Number(p.data.amountFcfa) || 0), 0);
    const totalStorageBytes =
      docsD.reduce((s, d) => s + (Number(d.data.sizeBytes) || 0), 0) +
      vidsD.reduce((s, v) => s + (Number(v.data.sizeBytes) || 0), 0);

    const instCounts = new Map<string, number>();
    const levelCounts = new Map<string, number>();
    for (const p of profsD) {
      const inst = String(p.data.institutionName || 'Non renseigné');
      const lvl = String(p.data.studyLevel || 'Autre');
      instCounts.set(inst, (instCounts.get(inst) || 0) + 1);
      levelCounts.set(lvl, (levelCounts.get(lvl) || 0) + 1);
    }

    const dayCounts = new Map<string, number>();
    for (const l of logsD) {
      const day = toIsoString(l.data.createdAt).slice(0, 10);
      dayCounts.set(day, (dayCounts.get(day) || 0) + 1);
    }

    const extMap = new Map<string, { files: number; bytes: number }>();
    for (const d of docsD) {
      const ext = String(d.data.extension || 'autre').toLowerCase();
      const prev = extMap.get(ext) || { files: 0, bytes: 0 };
      extMap.set(ext, { files: prev.files + 1, bytes: prev.bytes + (Number(d.data.sizeBytes) || 0) });
    }

    return {
      summary: {
        total_users: usersD.length,
        active_users: usersD.filter((u) => u.data.status === 'active').length,
        total_students: usersD.filter((u) => u.data.roleSlug !== 'admin').length,
        total_admins: usersD.filter((u) => u.data.roleSlug === 'admin').length,
        total_institutions: Math.max(DEFAULT_INSTITUTIONS.length, instCounts.size),
        total_semesters: semsD.length,
        total_units: unitsD.length,
        total_subjects: subsD.length,
        total_notes: notesD.length,
        total_documents: docsD.length,
        total_videos: vidsD.length,
        total_links: linksD.length,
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
    };
  }

  // ---------- PAYMENTS ----------
  if (pathname === '/api/admin/payments' && m === 'GET') {
    const [pub, adminCfg, paysD] = await Promise.all([
      getPublicConfigDoc(),
      getAdminConfigDoc(),
      listAllBounded('payments', 300),
    ]);
    const statusFilter = (searchParams.get('status') || '').trim();
    const providerFilter = (searchParams.get('provider') || '').trim();
    const qStr = (searchParams.get('q') || '').trim().toLowerCase();

    const allPayments = paysD
      .map((d) => toPaymentRecord(d.data))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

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
    return {
      payments: filtered,
      stats: {
        total: allPayments.length,
        pending: allPayments.filter((p) => p.status === 'pending').length,
        approved: approved.length,
        rejected: allPayments.filter((p) => p.status === 'rejected').length,
        revenue_fcfa: approved.reduce((s, p) => s + p.amount_fcfa, 0),
      },
      config: buildPaymentConfig(
        pub.settings.subscription_amount_fcfa ?? 15000,
        pub.merchantName,
        adminCfg.paymentPhoneNumber
      ),
    };
  }

  const reviewMatch = pathname.match(/^\/api\/admin\/payments\/(\d+)\/review$/);
  if (reviewMatch && m === 'PATCH') {
    const paymentDocId = reviewMatch[1];
    const decision = body.decision === 'approved' ? 'approved' : 'rejected';
    const adminNote = clampStr(body.admin_note, 400);
    const payRef = doc(db, 'payments', paymentDocId);
    let paySnap;
    try {
      paySnap = await getDoc(payRef);
    } catch (err) {
      wrapFirestoreError(err, OperationType.GET, `payments/${paymentDocId}`);
    }
    if (!paySnap.exists()) throw new ApiError('Paiement introuvable.', 404);
    const payData = paySnap.data();
    const targetUid = String(payData.userId);
    const nowIso = new Date().toISOString();

    try {
      const batch = writeBatch(db);
      batch.update(payRef, {
        status: decision,
        adminNote,
        reviewedBy: adminUid,
        reviewerEmail: clampStr(auth.currentUser?.email || '', 160),
        reviewedAt: nowIso,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', targetUid), {
        paymentStatus: decision === 'approved' ? 'paid' : 'rejected',
        hasPaidAccess: decision === 'approved',
        paidAt: decision === 'approved' ? nowIso : '',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      wrapFirestoreError(err, OperationType.WRITE, `payments/${paymentDocId}`);
    }

    await createNotificationDoc(
      targetUid,
      'payment',
      decision === 'approved' ? 'Accès SORA activé !' : 'Versement non validé',
      decision === 'approved'
        ? 'Votre paiement de 15 000 FCFA a été validé par l’administration SORA. Vous pouvez maintenant utiliser toute la plateforme.'
        : adminNote || 'Votre preuve de versement n’a pas pu être validée. Veuillez soumettre une référence valide.',
      decision === 'approved' ? '/setup-space' : '/activation'
    );
    await logActivity(
      decision === 'approved' ? 'payment_approved' : 'payment_rejected',
      'payment',
      Number(paymentDocId),
      `${payData.transactionRef} (${payData.userEmail})`,
      'admin'
    );
    return { ok: true };
  }

  // ---------- USERS MANAGEMENT ----------
  if (pathname === '/api/admin/users' && m === 'GET') {
    const [usersD, profsD, docsD, vidsD, semsD, subsD] = await Promise.all([
      listAllBounded('users', 300),
      listAllBounded('academicProfiles', 300),
      listAllBounded('documents', 300),
      listAllBounded('videos', 200),
      listAllBounded('semesters', 300),
      listAllBounded('subjects', 300),
    ]);

    const qStr = (searchParams.get('q') || '').trim().toLowerCase();
    const instFilter = (searchParams.get('institution') || '').trim().toLowerCase();
    const levelFilter = (searchParams.get('level') || '').trim().toLowerCase();
    const specFilter = (searchParams.get('specialty') || '').trim().toLowerCase();

    const profMap = new Map(profsD.map((p) => [p.docId, p.data]));

    const users = usersD
      .map((u) => {
        const uid = u.docId;
        const d = u.data;
        const prof = profMap.get(uid);
        const usedBytes =
          docsD.filter((x) => x.data.userId === uid).reduce((s, x) => s + (Number(x.data.sizeBytes) || 0), 0) +
          vidsD.filter((x) => x.data.userId === uid).reduce((s, x) => s + (Number(x.data.sizeBytes) || 0), 0);
        return {
          id: Number(d.numericId) || uidToNumericId(uid),
          uid,
          first_name: String(d.firstName || ''),
          last_name: String(d.lastName || ''),
          email: String(d.email || ''),
          status: d.status === 'suspended' ? 'suspended' : 'active',
          payment_status: String(d.paymentStatus || 'unpaid'),
          role_slug: d.roleSlug === 'admin' ? 'admin' : 'student',
          role_name: String(d.roleName || (d.roleSlug === 'admin' ? 'Administrateur' : 'Étudiant')),
          institution_name: String(prof?.institutionName || ''),
          study_level: String(prof?.studyLevel || ''),
          field_of_study: String(prof?.fieldOfStudy || ''),
          specialty: String(prof?.specialty || ''),
          last_login_at: d.lastLoginAt ? String(d.lastLoginAt) : null,
          used_bytes: usedBytes,
          quota_bytes: (Number(d.storageQuotaMb) || 500) * 1024 * 1024,
          semesters_count: semsD.filter((s) => s.data.userId === uid).length,
          subjects_count: subsD.filter((s) => s.data.userId === uid).length,
        };
      })
      .filter((u) => {
        if (qStr && !`${u.first_name} ${u.last_name} ${u.email}`.toLowerCase().includes(qStr)) return false;
        if (instFilter && !u.institution_name.toLowerCase().includes(instFilter)) return false;
        if (levelFilter && !u.study_level.toLowerCase().includes(levelFilter)) return false;
        if (specFilter && !`${u.field_of_study} ${u.specialty}`.toLowerCase().includes(specFilter)) return false;
        return true;
      });

    return { users };
  }

  const userMatch = pathname.match(/^\/api\/admin\/users\/(\d+)$/);
  if (userMatch) {
    const targetNumId = Number(userMatch[1]);
    const usersD = await listAllBounded('users', 300);
    const target = usersD.find((u) => (Number(u.data.numericId) || uidToNumericId(u.docId)) === targetNumId);
    if (!target) throw new ApiError('Utilisateur introuvable.', 404);
    const targetUid = target.docId;

    if (m === 'PATCH') {
      if (targetUid === adminUid && body.status === 'suspended') {
        throw new ApiError('Impossible de suspendre votre propre compte administrateur.', 400);
      }
      const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (body.status === 'active' || body.status === 'suspended') {
        updates.status = body.status;
      }
      if (body.role_slug === 'admin' || body.role_slug === 'student') {
        if (targetUid === adminUid && body.role_slug === 'student') {
          throw new ApiError('Impossible de retirer vos propres droits administrateur.', 400);
        }
        updates.roleSlug = body.role_slug;
        updates.roleName = body.role_slug === 'admin' ? 'Administrateur' : 'Étudiant';
        if (body.role_slug === 'admin') {
          updates.paymentStatus = 'exempt';
          updates.hasPaidAccess = true;
          updates.paidAt = new Date().toISOString();
          await setDoc(doc(db, 'admins', targetUid), {
            userId: targetUid,
            email: clampStr(target.data.email, 160),
            createdAt: serverTimestamp(),
          });
        } else {
          await deleteDoc(doc(db, 'admins', targetUid)).catch(() => undefined);
        }
      }
      if (typeof body.payment_status === 'string' && ['unpaid', 'pending', 'paid', 'rejected', 'exempt'].includes(body.payment_status)) {
        updates.paymentStatus = body.payment_status;
        const paid = body.payment_status === 'paid' || body.payment_status === 'exempt';
        updates.hasPaidAccess = paid;
        updates.paidAt = paid ? new Date().toISOString() : '';
      }
      if (typeof body.quota_mb === 'number' && body.quota_mb >= 50) {
        updates.storageQuotaMb = Math.min(50000, Math.floor(body.quota_mb));
      }
      try {
        await updateDoc(doc(db, 'users', targetUid), updates);
      } catch (err) {
        wrapFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
      }
      await logActivity('admin_user_updated', 'user', targetNumId, String(target.data.email || ''), 'admin');
      return { ok: true };
    }

    if (m === 'DELETE') {
      if (targetUid === adminUid) {
        throw new ApiError('Impossible de supprimer votre propre compte administrateur.', 400);
      }
      try {
        await deleteDoc(doc(db, 'users', targetUid));
        await deleteDoc(doc(db, 'academicProfiles', targetUid)).catch(() => undefined);
        await deleteDoc(doc(db, 'admins', targetUid)).catch(() => undefined);
      } catch (err) {
        wrapFirestoreError(err, OperationType.DELETE, `users/${targetUid}`);
      }
      await logActivity('admin_user_deleted', 'user', targetNumId, String(target.data.email || ''), 'admin');
      return { ok: true };
    }
  }

  // ---------- ACADEMICS SUPERVISION ----------
  if (pathname === '/api/admin/academics' && m === 'GET') {
    const [profsD, semsD, unitsD, usersD] = await Promise.all([
      listAllBounded('academicProfiles', 300),
      listAllBounded('semesters', 300),
      listAllBounded('teachingUnits', 300),
      listAllBounded('users', 300),
    ]);
    const userEmails = new Map(usersD.map((u) => [u.docId, String(u.data.email || '')]));
    const instCounts = new Map<string, { name: string; country: string; city: string; student_count: number }>();
    for (const def of DEFAULT_INSTITUTIONS) {
      instCounts.set(def.name, { name: def.name, country: def.country, city: def.city, student_count: 0 });
    }
    const fieldCounts = new Map<string, number>();
    for (const p of profsD) {
      const name = String(p.data.institutionName || '').trim();
      if (name) {
        const cur = instCounts.get(name) || { name, country: String(p.data.country || ''), city: '', student_count: 0 };
        cur.student_count += 1;
        instCounts.set(name, cur);
      }
      const f = String(p.data.fieldOfStudy || '').trim();
      if (f) fieldCounts.set(f, (fieldCounts.get(f) || 0) + 1);
    }

    const semWithUe = new Set(unitsD.map((u) => Number(u.data.semesterId)));
    const anomalies = semsD
      .filter((s) => !semWithUe.has(Number(s.data.id)))
      .slice(0, 20)
      .map((s) => ({
        type: 'empty_semester',
        entity_id: Number(s.data.id),
        label: String(s.data.name || 'Semestre'),
        owner_email: userEmails.get(String(s.data.userId)) || '—',
        created_at: toIsoString(s.data.createdAt),
      }));

    return {
      institutions: Array.from(instCounts.values())
        .map((v, idx) => ({ id: idx + 1, ...v }))
        .sort((a, b) => b.student_count - a.student_count || a.name.localeCompare(b.name)),
      fields: Array.from(fieldCounts.entries()).map(([field, students]) => ({ field, students })),
      anomalies,
    };
  }

  // ---------- STORAGE SUPERVISION ----------
  if (pathname === '/api/admin/storage' && m === 'GET') {
    const [docsD, usersD] = await Promise.all([listAllBounded('documents', 300), listAllBounded('users', 300)]);
    const userMap = new Map(usersD.map((u) => [u.docId, u.data]));
    const files = docsD
      .map((d) => {
        const item = toDocument(d.data);
        const owner = userMap.get(String(d.data.userId));
        return {
          id: item.id,
          display_name: item.display_name,
          extension: item.extension,
          size_bytes: item.size_bytes,
          is_flagged: item.is_flagged,
          flag_reason: item.is_flagged === 1 ? 'Vérification requise' : '',
          created_at: item.created_at,
          owner_email: String(owner?.email || '—'),
        };
      })
      .sort((a, b) => b.size_bytes - a.size_bytes);

    const topConsumers = usersD
      .map((u) => {
        const used = docsD
          .filter((d) => d.data.userId === u.docId)
          .reduce((s, d) => s + (Number(d.data.sizeBytes) || 0), 0);
        return {
          id: Number(u.data.numericId) || uidToNumericId(u.docId),
          first_name: String(u.data.firstName || ''),
          last_name: String(u.data.lastName || ''),
          email: String(u.data.email || ''),
          used_bytes: used,
          quota_bytes: (Number(u.data.storageQuotaMb) || 500) * 1024 * 1024,
        };
      })
      .sort((a, b) => b.used_bytes - a.used_bytes)
      .slice(0, 10);

    return { files, topConsumers };
  }

  const flagMatch = pathname.match(/^\/api\/admin\/storage\/documents\/(\d+)\/flag$/);
  if (flagMatch && m === 'PATCH') {
    try {
      await updateDoc(doc(db, 'documents', flagMatch[1]), {
        isFlagged: body.is_flagged ? 1 : 0,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      wrapFirestoreError(err, OperationType.UPDATE, `documents/${flagMatch[1]}`);
    }
    return { ok: true };
  }

  // ---------- SETTINGS ----------
  if (pathname === '/api/admin/settings') {
    if (m === 'GET') {
      const [pub, adminCfg] = await Promise.all([getPublicConfigDoc(), getAdminConfigDoc()]);
      return {
        ...pub.settings,
        default_quota_mb: adminCfg.defaultQuotaMb,
        payment_phone_number: adminCfg.paymentPhoneNumber,
      };
    }
    if (m === 'PATCH') {
      const pubSnap = await getDoc(doc(db, 'publicConfig', 'app'));
      const curPub = pubSnap.exists() ? pubSnap.data() : DEFAULT_PUBLIC_CONFIG;
      try {
        const batch = writeBatch(db);
        batch.set(doc(db, 'publicConfig', 'app'), {
          hasAdminAccount: true,
          adminUid: String(curPub.adminUid || adminUid),
          appName: clampStr(body.app_name || curPub.appName || 'SORA', 80) || 'SORA',
          slogan: clampStr(body.slogan ?? curPub.slogan ?? '', 200),
          logoUrl: clampStr(curPub.logoUrl || '/icon.svg', 300),
          primaryColor: clampStr(body.primary_color || curPub.primaryColor || '#0B162C', 20),
          accentColor: clampStr(body.accent_color || curPub.accentColor || '#2563EB', 20),
          maxFileSizeMb: Math.max(1, Math.min(200, Number(body.max_file_size_mb ?? curPub.maxFileSizeMb ?? 25))),
          allowedExtensions: clampStr(body.allowed_extensions ?? curPub.allowedExtensions ?? '', 300),
          maintenanceMode: body.maintenance_mode ? 1 : 0,
          generalAnnouncement: clampStr(body.general_announcement ?? '', 500),
          termsOfService: clampStr(body.terms_of_service ?? curPub.termsOfService ?? '', 4000),
          subscriptionAmountFcfa: Math.max(
            0,
            Math.min(5000000, Number(body.subscription_amount_fcfa ?? curPub.subscriptionAmountFcfa ?? 15000))
          ),
          merchantName: String(curPub.merchantName || DEFAULT_PUBLIC_CONFIG.merchantName),
          updatedAt: serverTimestamp(),
        });
        batch.set(doc(db, 'adminConfig', 'settings'), {
          paymentPhoneNumber: clampStr(body.payment_phone_number || DEFAULT_ADMIN_CONFIG.paymentPhoneNumber, 40),
          defaultQuotaMb: Math.max(50, Math.min(50000, Number(body.default_quota_mb ?? 500))),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
      } catch (err) {
        wrapFirestoreError(err, OperationType.WRITE, 'publicConfig/app');
      }
      await logActivity('settings_updated', 'settings', 1, 'Paramètres globaux mis à jour', 'admin');
      return { ok: true };
    }
  }

  // ---------- BROADCAST ----------
  if (pathname === '/api/admin/broadcast' && m === 'POST') {
    const title = clampStr(body.title, 160);
    const message = clampStr(body.message, 600);
    if (!title || !message) throw new ApiError('Titre et message requis.', 400);
    const usersD = await listAllBounded('users', 200);
    const activeUsers = usersD.filter((u) => u.data.status === 'active');
    for (const u of activeUsers) {
      await createNotificationDoc(u.docId, 'admin', title, message, '/app/notifications');
    }
    await logActivity('broadcast_sent', 'notification', activeUsers.length, title, 'admin');
    return { sent: activeUsers.length };
  }

  // ---------- ACTIVITY LOGS ----------
  if (pathname === '/api/admin/logs' && m === 'GET') {
    const actionFilter = (searchParams.get('action') || '').trim().toLowerCase();
    const limitNum = Math.min(200, Math.max(10, Number(searchParams.get('limit') || 120)));
    const logsD = await listAllBounded('activityLogs', limitNum);
    return logsD
      .map((d) => toActivityLog(d.data))
      .filter((l) => !actionFilter || l.action.toLowerCase().includes(actionFilter))
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  throw new ApiError(`Endpoint admin introuvable (${m} ${pathname}).`, 404);
}
