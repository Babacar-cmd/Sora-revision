import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  academicProfiles,
  academicYears,
  documents,
  folders,
  notes,
  notifications,
  savedLinks,
  semesters,
  subjects,
  teachingUnits,
  videos,
} from '../../db/schema.ts';
import {
  requireAuth,
  requireDbUser,
  requirePaidOrAdmin,
  type AuthRequest,
} from '../../middleware/auth.ts';
import {
  blocksToPlainText,
  clampStr,
  createNotification,
  detectVideoPlatform,
  ensureUploadsDir,
  extractDomain,
  getOrCreateSettings,
  parsePositiveInt,
  removeUploadFileIfExists,
  safeResolveUploadPath,
  toAcademicProfile,
  toAcademicYear,
  toDocument,
  toFolder,
  toNote,
  toNotification,
  toSavedLink,
  toSemester,
  toSubject,
  toTeachingUnit,
  toVideo,
  UPLOADS_DIR,
} from '../helpers.ts';

ensureUploadsDir();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureUploadsDir();
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const rawExt = path.extname(file.originalname || '').toLowerCase().replace(/[^a-z0-9.]/g, '').slice(0, 12);
    cb(null, `${crypto.randomUUID()}${rawExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 },
});

export const studentAcademicsRouter = Router();

studentAcademicsRouter.use(requireAuth, requireDbUser, requirePaidOrAdmin);

// ---------- STUDENT DASHBOARD ----------
studentAcademicsRouter.get('/dashboard', async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const [
      settingsRow,
      profileRows,
      yearRows,
      semRows,
      unitRows,
      subRows,
      noteRows,
      docRows,
      vidRows,
      linkRows,
    ] = await Promise.all([
      getOrCreateSettings(),
      db.select().from(academicProfiles).where(eq(academicProfiles.userId, dbUser.id)).limit(1),
      db.select().from(academicYears).where(eq(academicYears.userId, dbUser.id)),
      db.select().from(semesters).where(eq(semesters.userId, dbUser.id)),
      db.select().from(teachingUnits).where(eq(teachingUnits.userId, dbUser.id)),
      db.select().from(subjects).where(eq(subjects.userId, dbUser.id)),
      db.select().from(notes).where(eq(notes.userId, dbUser.id)),
      db.select().from(documents).where(eq(documents.userId, dbUser.id)),
      db.select().from(videos).where(eq(videos.userId, dbUser.id)),
      db.select().from(savedLinks).where(eq(savedLinks.userId, dbUser.id)),
    ]);

    const yearMap = new Map(yearRows.map((y) => [y.id, y]));
    const semMap = new Map(semRows.map((s) => [s.id, s]));
    const unitMap = new Map(unitRows.map((u) => [u.id, u]));

    const activeSubjects = subRows
      .filter((s) => s.isArchived === 0)
      .map((s) => {
        const sub = toSubject(s);
        const tu = unitMap.get(s.teachingUnitId);
        const sem = tu ? semMap.get(tu.semesterId) : undefined;
        const yr = sem ? yearMap.get(sem.academicYearId) : undefined;
        const docsCount = docRows.filter((d) => d.subjectId === s.id).length;
        return {
          ...sub,
          tu_code: tu?.code || '',
          tu_title: tu?.title || '',
          semester_name: sem?.name || '',
          academic_year_label: yr?.label || '',
          notes_count: noteRows.filter((n) => n.subjectId === s.id && n.isArchived === 0).length,
          documents_count: docsCount,
          docs_count: docsCount,
          videos_count: vidRows.filter((v) => v.subjectId === s.id).length,
          links_count: linkRows.filter((l) => l.subjectId === s.id).length,
        };
      });

    const usedBytes =
      docRows.reduce((sum, d) => sum + (Number(d.sizeBytes) || 0), 0) +
      vidRows.reduce((sum, v) => sum + (Number(v.sizeBytes) || 0), 0);

    res.json({
      profile: profileRows[0] ? toAcademicProfile(profileRows[0]) : null,
      counts: {
        years: yearRows.filter((y) => y.isArchived === 0).length,
        semesters: semRows.filter((s) => s.isArchived === 0).length,
        teaching_units: unitRows.length,
        subjects: activeSubjects.length,
        notes: noteRows.filter((n) => n.isArchived === 0).length,
        documents: docRows.length,
        videos: vidRows.length,
        links: linkRows.length,
      },
      favoriteSubjects: activeSubjects.filter((s) => s.is_favorite === 1).slice(0, 6),
      recentSubjects: [...activeSubjects].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 6),
      recentActivities: [],
      quota: {
        quota_bytes: (dbUser.storageQuotaMb || 500) * 1024 * 1024,
        used_bytes: usedBytes,
      },
      announcement: settingsRow.generalAnnouncement || '',
    });
  } catch (error) {
    console.error('GET /api/dashboard failed:', error);
    res.status(500).json({ error: 'Impossible de charger votre tableau de bord.' });
  }
});

// ---------- ACADEMICS TREE ----------
studentAcademicsRouter.get('/academics/tree', async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const showArchived = req.query.archived === 'true';

    const [yearRows, semRows, unitRows, subRows, noteRows, docRows, vidRows, linkRows] = await Promise.all([
      db.select().from(academicYears).where(eq(academicYears.userId, dbUser.id)),
      db.select().from(semesters).where(eq(semesters.userId, dbUser.id)),
      db.select().from(teachingUnits).where(eq(teachingUnits.userId, dbUser.id)),
      db.select().from(subjects).where(eq(subjects.userId, dbUser.id)),
      db.select().from(notes).where(eq(notes.userId, dbUser.id)),
      db.select().from(documents).where(eq(documents.userId, dbUser.id)),
      db.select().from(videos).where(eq(videos.userId, dbUser.id)),
      db.select().from(savedLinks).where(eq(savedLinks.userId, dbUser.id)),
    ]);

    const years = yearRows
      .map(toAcademicYear)
      .filter((y) => showArchived || y.is_archived === 0)
      .sort((a, b) => b.is_current - a.is_current || b.created_at.localeCompare(a.created_at));

    const sems = semRows
      .map(toSemester)
      .filter((s) => showArchived || s.is_archived === 0)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));

    const units = unitRows.map(toTeachingUnit).sort((a, b) => a.created_at.localeCompare(b.created_at));
    const semMap = new Map(sems.map((s) => [s.id, s]));
    const unitMap = new Map(units.map((u) => [u.id, u]));

    const subs = subRows
      .map((row) => {
        const sub = toSubject(row);
        const tu = unitMap.get(sub.teaching_unit_id);
        const sem = tu ? semMap.get(tu.semester_id) : undefined;
        const docsCount = docRows.filter((d) => d.subjectId === sub.id).length;
        return {
          ...sub,
          tu_code: tu?.code || '',
          tu_title: tu?.title || '',
          semester_name: sem?.name || '',
          notes_count: noteRows.filter((n) => n.subjectId === sub.id && n.isArchived === 0).length,
          documents_count: docsCount,
          docs_count: docsCount,
          videos_count: vidRows.filter((v) => v.subjectId === sub.id).length,
          links_count: linkRows.filter((l) => l.subjectId === sub.id).length,
        };
      })
      .filter((s) => showArchived || s.is_archived === 0);

    res.json({ years, semesters: sems, teachingUnits: units, subjects: subs });
  } catch (error) {
    console.error('GET /api/academics/tree failed:', error);
    res.status(500).json({ error: 'Impossible de charger votre parcours académique.' });
  }
});

// ---------- ACADEMIC YEARS CRUD ----------
studentAcademicsRouter.post('/academics/years', async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const label = clampStr(req.body?.label, 60);
    if (label.length < 2) {
      res.status(400).json({ error: 'Libellé d’année requis.' });
      return;
    }
    const [created] = await db
      .insert(academicYears)
      .values({
        userId: dbUser.id,
        label,
        startDate: clampStr(req.body?.start_date, 32),
        endDate: clampStr(req.body?.end_date, 32),
        isCurrent: req.body?.is_current ? 1 : 0,
        isArchived: 0,
      })
      .returning();
    res.json(toAcademicYear(created));
  } catch (error) {
    console.error('POST /api/academics/years failed:', error);
    res.status(500).json({ error: 'Création de l’année impossible.' });
  }
});

studentAcademicsRouter.patch('/academics/years/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const patch: Partial<typeof academicYears.$inferInsert> = { updatedAt: new Date() };
    if (typeof req.body?.label === 'string') patch.label = clampStr(req.body.label, 60);
    if (typeof req.body?.start_date === 'string') patch.startDate = clampStr(req.body.start_date, 32);
    if (typeof req.body?.end_date === 'string') patch.endDate = clampStr(req.body.end_date, 32);
    if (req.body?.is_current !== undefined) patch.isCurrent = req.body.is_current ? 1 : 0;
    if (req.body?.is_archived !== undefined) patch.isArchived = req.body.is_archived ? 1 : 0;

    const updated = await db
      .update(academicYears)
      .set(patch)
      .where(and(eq(academicYears.id, id), eq(academicYears.userId, req.dbUser!.id)))
      .returning({ id: academicYears.id });

    if (updated.length === 0) {
      res.status(404).json({ error: 'Année introuvable.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('PATCH /api/academics/years/:id failed:', error);
    res.status(500).json({ error: 'Mise à jour impossible.' });
  }
});

studentAcademicsRouter.delete('/academics/years/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const deleted = await db
      .delete(academicYears)
      .where(and(eq(academicYears.id, id), eq(academicYears.userId, req.dbUser!.id)))
      .returning({ id: academicYears.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Année introuvable.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/academics/years/:id failed:', error);
    res.status(500).json({ error: 'Suppression impossible.' });
  }
});

// ---------- SEMESTERS CRUD ----------
studentAcademicsRouter.post('/academics/semesters', async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const academicYearId = parsePositiveInt(req.body?.academic_year_id);
    const name = clampStr(req.body?.name, 100);
    if (!academicYearId || !name) {
      res.status(400).json({ error: 'Année et nom du semestre requis.' });
      return;
    }
    const [parent] = await db
      .select({ id: academicYears.id })
      .from(academicYears)
      .where(and(eq(academicYears.id, academicYearId), eq(academicYears.userId, dbUser.id)))
      .limit(1);
    if (!parent) {
      res.status(404).json({ error: 'Année académique introuvable.' });
      return;
    }

    const [created] = await db
      .insert(semesters)
      .values({
        userId: dbUser.id,
        academicYearId,
        name,
        description: clampStr(req.body?.description, 500),
        periodStart: clampStr(req.body?.period_start, 32),
        periodEnd: clampStr(req.body?.period_end, 32),
        isArchived: 0,
      })
      .returning();

    res.json(toSemester(created));
  } catch (error) {
    console.error('POST /api/academics/semesters failed:', error);
    res.status(500).json({ error: 'Création du semestre impossible.' });
  }
});

studentAcademicsRouter.patch('/academics/semesters/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const patch: Partial<typeof semesters.$inferInsert> = { updatedAt: new Date() };
    if (typeof req.body?.name === 'string') patch.name = clampStr(req.body.name, 100);
    if (typeof req.body?.description === 'string') patch.description = clampStr(req.body.description, 500);
    if (typeof req.body?.period_start === 'string') patch.periodStart = clampStr(req.body.period_start, 32);
    if (typeof req.body?.period_end === 'string') patch.periodEnd = clampStr(req.body.period_end, 32);
    if (req.body?.is_archived !== undefined) patch.isArchived = req.body.is_archived ? 1 : 0;

    const updated = await db
      .update(semesters)
      .set(patch)
      .where(and(eq(semesters.id, id), eq(semesters.userId, req.dbUser!.id)))
      .returning({ id: semesters.id });
    if (updated.length === 0) {
      res.status(404).json({ error: 'Semestre introuvable.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('PATCH /api/academics/semesters/:id failed:', error);
    res.status(500).json({ error: 'Mise à jour impossible.' });
  }
});

studentAcademicsRouter.delete('/academics/semesters/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const deleted = await db
      .delete(semesters)
      .where(and(eq(semesters.id, id), eq(semesters.userId, req.dbUser!.id)))
      .returning({ id: semesters.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Semestre introuvable.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/academics/semesters/:id failed:', error);
    res.status(500).json({ error: 'Suppression impossible.' });
  }
});

// ---------- TEACHING UNITS CRUD ----------
studentAcademicsRouter.post('/academics/units', async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const semesterId = parsePositiveInt(req.body?.semester_id);
    const title = clampStr(req.body?.title, 140);
    if (!semesterId || !title) {
      res.status(400).json({ error: 'Semestre et intitulé UE requis.' });
      return;
    }
    const [parent] = await db
      .select({ id: semesters.id })
      .from(semesters)
      .where(and(eq(semesters.id, semesterId), eq(semesters.userId, dbUser.id)))
      .limit(1);
    if (!parent) {
      res.status(404).json({ error: 'Semestre introuvable.' });
      return;
    }

    const [created] = await db
      .insert(teachingUnits)
      .values({
        userId: dbUser.id,
        semesterId,
        code: clampStr(req.body?.code, 32),
        title,
        description: clampStr(req.body?.description, 500),
        coefficient: Math.max(0, Math.min(100, Number(req.body?.coefficient) || 0)),
        credits: Math.max(0, Math.min(100, Number(req.body?.credits) || 0)),
      })
      .returning();

    res.json(toTeachingUnit(created));
  } catch (error) {
    console.error('POST /api/academics/units failed:', error);
    res.status(500).json({ error: 'Création de l’UE impossible.' });
  }
});

studentAcademicsRouter.patch('/academics/units/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const patch: Partial<typeof teachingUnits.$inferInsert> = { updatedAt: new Date() };
    if (typeof req.body?.code === 'string') patch.code = clampStr(req.body.code, 32);
    if (typeof req.body?.title === 'string') patch.title = clampStr(req.body.title, 140);
    if (typeof req.body?.description === 'string') patch.description = clampStr(req.body.description, 500);
    if (req.body?.coefficient !== undefined) patch.coefficient = Math.max(0, Math.min(100, Number(req.body.coefficient) || 0));
    if (req.body?.credits !== undefined) patch.credits = Math.max(0, Math.min(100, Number(req.body.credits) || 0));

    const updated = await db
      .update(teachingUnits)
      .set(patch)
      .where(and(eq(teachingUnits.id, id), eq(teachingUnits.userId, req.dbUser!.id)))
      .returning({ id: teachingUnits.id });
    if (updated.length === 0) {
      res.status(404).json({ error: 'UE introuvable.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('PATCH /api/academics/units/:id failed:', error);
    res.status(500).json({ error: 'Mise à jour impossible.' });
  }
});

studentAcademicsRouter.delete('/academics/units/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const deleted = await db
      .delete(teachingUnits)
      .where(and(eq(teachingUnits.id, id), eq(teachingUnits.userId, req.dbUser!.id)))
      .returning({ id: teachingUnits.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: 'UE introuvable.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/academics/units/:id failed:', error);
    res.status(500).json({ error: 'Suppression impossible.' });
  }
});

// ---------- SUBJECTS CRUD & WORKSPACE ----------
studentAcademicsRouter.post('/academics/subjects', async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const teachingUnitId = parsePositiveInt(req.body?.teaching_unit_id);
    const name = clampStr(req.body?.name, 140);
    if (!teachingUnitId || !name) {
      res.status(400).json({ error: 'UE et nom de matière requis.' });
      return;
    }
    const [parent] = await db
      .select({ id: teachingUnits.id })
      .from(teachingUnits)
      .where(and(eq(teachingUnits.id, teachingUnitId), eq(teachingUnits.userId, dbUser.id)))
      .limit(1);
    if (!parent) {
      res.status(404).json({ error: 'UE introuvable.' });
      return;
    }

    const [created] = await db
      .insert(subjects)
      .values({
        userId: dbUser.id,
        teachingUnitId,
        name,
        code: clampStr(req.body?.code, 32),
        description: clampStr(req.body?.description, 600),
        teacher: clampStr(req.body?.teacher, 120),
        coefficient: Math.max(0, Math.min(100, Number(req.body?.coefficient) || 0)),
        credits: Math.max(0, Math.min(100, Number(req.body?.credits) || 0)),
        color: clampStr(req.body?.color || '#2563EB', 20) || '#2563EB',
        icon: clampStr(req.body?.icon || 'book', 40) || 'book',
      })
      .returning();

    res.json(toSubject(created));
  } catch (error) {
    console.error('POST /api/academics/subjects failed:', error);
    res.status(500).json({ error: 'Création de la matière impossible.' });
  }
});

studentAcademicsRouter.get('/subjects/:id', async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const subId = parsePositiveInt(req.params.id);
    if (!subId) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }

    const [subRow] = await db
      .select()
      .from(subjects)
      .where(and(eq(subjects.id, subId), eq(subjects.userId, dbUser.id)))
      .limit(1);

    if (!subRow) {
      res.status(404).json({ error: 'Matière introuvable.' });
      return;
    }

    const [tuRows, noteRows, docRows, vidRows, linkRows] = await Promise.all([
      db.select().from(teachingUnits).where(and(eq(teachingUnits.id, subRow.teachingUnitId), eq(teachingUnits.userId, dbUser.id))).limit(1),
      db.select().from(notes).where(and(eq(notes.subjectId, subId), eq(notes.userId, dbUser.id))),
      db.select().from(documents).where(and(eq(documents.subjectId, subId), eq(documents.userId, dbUser.id))),
      db.select().from(videos).where(and(eq(videos.subjectId, subId), eq(videos.userId, dbUser.id))),
      db.select().from(savedLinks).where(and(eq(savedLinks.subjectId, subId), eq(savedLinks.userId, dbUser.id))),
    ]);

    const tu = tuRows[0];
    let semesterName = '';
    if (tu) {
      const [sem] = await db
        .select({ name: semesters.name })
        .from(semesters)
        .where(and(eq(semesters.id, tu.semesterId), eq(semesters.userId, dbUser.id)))
        .limit(1);
      semesterName = sem?.name || '';
    }

    res.json({
      subject: {
        ...toSubject(subRow),
        tu_code: tu?.code || '',
        tu_title: tu?.title || '',
        semester_name: semesterName,
      },
      stats: {
        notes: noteRows.filter((n) => n.isArchived === 0).length,
        documents: docRows.length,
        videos: vidRows.length,
        links: linkRows.length,
        storage_bytes:
          docRows.reduce((s, d) => s + (Number(d.sizeBytes) || 0), 0) +
          vidRows.reduce((s, v) => s + (Number(v.sizeBytes) || 0), 0),
      },
      recentActivity: [],
    });
  } catch (error) {
    console.error('GET /api/subjects/:id failed:', error);
    res.status(500).json({ error: 'Impossible de charger la matière.' });
  }
});

studentAcademicsRouter.patch('/subjects/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const patch: Partial<typeof subjects.$inferInsert> = { updatedAt: new Date() };
    if (typeof req.body?.name === 'string') patch.name = clampStr(req.body.name, 140);
    if (typeof req.body?.code === 'string') patch.code = clampStr(req.body.code, 32);
    if (typeof req.body?.description === 'string') patch.description = clampStr(req.body.description, 600);
    if (typeof req.body?.teacher === 'string') patch.teacher = clampStr(req.body.teacher, 120);
    if (req.body?.coefficient !== undefined) patch.coefficient = Math.max(0, Math.min(100, Number(req.body.coefficient) || 0));
    if (req.body?.credits !== undefined) patch.credits = Math.max(0, Math.min(100, Number(req.body.credits) || 0));
    if (typeof req.body?.color === 'string') patch.color = clampStr(req.body.color, 20);
    if (req.body?.is_favorite !== undefined) patch.isFavorite = req.body.is_favorite ? 1 : 0;
    if (req.body?.is_archived !== undefined) patch.isArchived = req.body.is_archived ? 1 : 0;

    const updated = await db
      .update(subjects)
      .set(patch)
      .where(and(eq(subjects.id, id), eq(subjects.userId, req.dbUser!.id)))
      .returning({ id: subjects.id });
    if (updated.length === 0) {
      res.status(404).json({ error: 'Matière introuvable.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('PATCH /api/subjects/:id failed:', error);
    res.status(500).json({ error: 'Mise à jour impossible.' });
  }
});

studentAcademicsRouter.delete('/subjects/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const deleted = await db
      .delete(subjects)
      .where(and(eq(subjects.id, id), eq(subjects.userId, req.dbUser!.id)))
      .returning({ id: subjects.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Matière introuvable.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/subjects/:id failed:', error);
    res.status(500).json({ error: 'Suppression impossible.' });
  }
});

// ---------- NOTES CRUD ----------
studentAcademicsRouter.get('/notes', async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const showArchived = req.query.archived === 'true';

    const [noteRows, subRows, unitRows, semRows] = await Promise.all([
      db
        .select()
        .from(notes)
        .where(eq(notes.userId, dbUser.id))
        .orderBy(desc(notes.isPinned), desc(notes.updatedAt)),
      db.select().from(subjects).where(eq(subjects.userId, dbUser.id)),
      db.select().from(teachingUnits).where(eq(teachingUnits.userId, dbUser.id)),
      db.select().from(semesters).where(eq(semesters.userId, dbUser.id)),
    ]);

    const semMap = new Map(semRows.map((s) => [s.id, s]));
    const unitMap = new Map(unitRows.map((u) => [u.id, u]));
    const subMap = new Map(subRows.map((s) => [s.id, s]));

    const archivedCount = noteRows.filter((n) => n.isArchived === 1).length;

    const enrichedNotes = noteRows
      .filter((n) => n.isArchived === (showArchived ? 1 : 0))
      .map((row) => {
        const sub = subMap.get(row.subjectId);
        const tu = sub ? unitMap.get(sub.teachingUnitId) : undefined;
        const sem = tu ? semMap.get(tu.semesterId) : undefined;
        return {
          ...toNote(row),
          subject_name: sub?.name || 'Matière',
          subject_code: sub?.code || '',
          subject_color: sub?.color || '#2563EB',
          semester_name: sem?.name || '',
          tu_code: tu?.code || '',
        };
      });

    const activeSubjects = subRows
      .filter((s) => s.isArchived === 0)
      .map((s) => {
        const tu = unitMap.get(s.teachingUnitId);
        const sem = tu ? semMap.get(tu.semesterId) : undefined;
        return {
          id: s.id,
          name: s.name,
          code: s.code || '',
          color: s.color || '#2563EB',
          semester_name: sem?.name || '',
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));

    res.json({
      notes: enrichedNotes,
      subjects: activeSubjects,
      archivedCount,
    });
  } catch (error) {
    console.error('GET /api/notes failed:', error);
    res.status(500).json({ error: 'Impossible de charger vos notes.' });
  }
});

studentAcademicsRouter.get('/subjects/:id/notes', async (req: AuthRequest, res) => {
  try {
    const subjectId = parsePositiveInt(req.params.id);
    if (!subjectId) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const showArchived = req.query.archived === 'true';
    const rows = await db
      .select()
      .from(notes)
      .where(
        and(
          eq(notes.subjectId, subjectId),
          eq(notes.userId, req.dbUser!.id),
          eq(notes.isArchived, showArchived ? 1 : 0)
        )
      )
      .orderBy(desc(notes.isPinned), desc(notes.updatedAt));

    res.json(rows.map(toNote));
  } catch (error) {
    console.error('GET /api/subjects/:id/notes failed:', error);
    res.status(500).json({ error: 'Impossible de charger les notes.' });
  }
});

studentAcademicsRouter.post('/subjects/:id/notes', async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const subjectId = parsePositiveInt(req.params.id);
    if (!subjectId) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const [sub] = await db
      .select({ id: subjects.id })
      .from(subjects)
      .where(and(eq(subjects.id, subjectId), eq(subjects.userId, dbUser.id)))
      .limit(1);
    if (!sub) {
      res.status(404).json({ error: 'Matière introuvable.' });
      return;
    }

    const blocks = Array.isArray(req.body?.blocks)
      ? req.body.blocks
      : [{ id: 'b1', type: 'paragraph', content: '' }];

    const [created] = await db
      .insert(notes)
      .values({
        userId: dbUser.id,
        subjectId,
        title: clampStr(req.body?.title || 'Nouvelle note', 200) || 'Nouvelle note',
        contentJson: clampStr(JSON.stringify(blocks), 200000),
        plainText: clampStr(blocksToPlainText(blocks), 120000),
        category: clampStr(req.body?.category || 'Cours', 60) || 'Cours',
        isPinned: 0,
        isArchived: 0,
        version: 1,
      })
      .returning();

    res.json(toNote(created));
  } catch (error) {
    console.error('POST /api/subjects/:id/notes failed:', error);
    res.status(500).json({ error: 'Création de la note impossible.' });
  }
});

studentAcademicsRouter.patch('/notes/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(notes)
      .where(and(eq(notes.id, id), eq(notes.userId, req.dbUser!.id)))
      .limit(1);

    if (!existing) {
      res.status(404).json({ error: 'Note introuvable.' });
      return;
    }

    if (
      typeof req.body?.expected_version === 'number' &&
      req.body.expected_version !== existing.version
    ) {
      res.status(409).json({
        error: 'Conflit de version détecté.',
        serverNote: toNote(existing),
      });
      return;
    }

    const patch: Partial<typeof notes.$inferInsert> = {
      version: existing.version + 1,
      updatedAt: new Date(),
    };
    if (typeof req.body?.title === 'string') patch.title = clampStr(req.body.title, 200) || 'Sans titre';
    if (typeof req.body?.category === 'string') patch.category = clampStr(req.body.category, 60) || 'Cours';
    if (Array.isArray(req.body?.blocks)) {
      patch.contentJson = clampStr(JSON.stringify(req.body.blocks), 200000);
      patch.plainText = clampStr(blocksToPlainText(req.body.blocks), 120000);
    }
    if (req.body?.is_pinned !== undefined) patch.isPinned = req.body.is_pinned ? 1 : 0;
    if (req.body?.is_archived !== undefined) patch.isArchived = req.body.is_archived ? 1 : 0;

    const [updated] = await db
      .update(notes)
      .set(patch)
      .where(and(eq(notes.id, id), eq(notes.userId, req.dbUser!.id)))
      .returning();

    res.json(toNote(updated));
  } catch (error) {
    console.error('PATCH /api/notes/:id failed:', error);
    res.status(500).json({ error: 'Sauvegarde de la note impossible.' });
  }
});

studentAcademicsRouter.delete('/notes/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const deleted = await db
      .delete(notes)
      .where(and(eq(notes.id, id), eq(notes.userId, req.dbUser!.id)))
      .returning({ id: notes.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Note introuvable.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/notes/:id failed:', error);
    res.status(500).json({ error: 'Suppression impossible.' });
  }
});

// ---------- FOLDERS & DOCUMENTS ----------
studentAcademicsRouter.post('/subjects/:id/folders', async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const subjectId = parsePositiveInt(req.params.id);
    const name = clampStr(req.body?.name, 100);
    if (!subjectId || !name) {
      res.status(400).json({ error: 'Nom de dossier requis.' });
      return;
    }
    const [sub] = await db
      .select({ id: subjects.id })
      .from(subjects)
      .where(and(eq(subjects.id, subjectId), eq(subjects.userId, dbUser.id)))
      .limit(1);
    if (!sub) {
      res.status(404).json({ error: 'Matière introuvable.' });
      return;
    }

    const [created] = await db
      .insert(folders)
      .values({ userId: dbUser.id, subjectId, name })
      .returning();

    res.json(toFolder(created));
  } catch (error) {
    console.error('POST /api/subjects/:id/folders failed:', error);
    res.status(500).json({ error: 'Création du dossier impossible.' });
  }
});

studentAcademicsRouter.delete('/folders/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const deleted = await db
      .delete(folders)
      .where(and(eq(folders.id, id), eq(folders.userId, req.dbUser!.id)))
      .returning({ id: folders.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Dossier introuvable.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/folders/:id failed:', error);
    res.status(500).json({ error: 'Suppression impossible.' });
  }
});

studentAcademicsRouter.get('/subjects/:id/documents', async (req: AuthRequest, res) => {
  try {
    const subjectId = parsePositiveInt(req.params.id);
    if (!subjectId) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const [folderRows, docRows] = await Promise.all([
      db.select().from(folders).where(and(eq(folders.subjectId, subjectId), eq(folders.userId, req.dbUser!.id))),
      db
        .select()
        .from(documents)
        .where(and(eq(documents.subjectId, subjectId), eq(documents.userId, req.dbUser!.id)))
        .orderBy(desc(documents.isImportant), desc(documents.createdAt)),
    ]);
    res.json({
      folders: folderRows.map(toFolder),
      documents: docRows.map(toDocument),
    });
  } catch (error) {
    console.error('GET /api/subjects/:id/documents failed:', error);
    res.status(500).json({ error: 'Impossible de charger les documents.' });
  }
});

studentAcademicsRouter.post(
  '/subjects/:id/documents',
  upload.single('file'),
  async (req: AuthRequest, res) => {
    try {
      const dbUser = req.dbUser!;
      const subjectId = parsePositiveInt(req.params.id);
      const file = req.file;
      if (!subjectId || !file) {
        if (file) removeUploadFileIfExists(file.filename);
        res.status(400).json({ error: 'Fichier requis.' });
        return;
      }

      const [sub, settingsRow] = await Promise.all([
        db
          .select({ id: subjects.id })
          .from(subjects)
          .where(and(eq(subjects.id, subjectId), eq(subjects.userId, dbUser.id)))
          .limit(1),
        getOrCreateSettings(),
      ]);

      if (sub.length === 0) {
        removeUploadFileIfExists(file.filename);
        res.status(404).json({ error: 'Matière introuvable.' });
        return;
      }

      const maxBytes = (settingsRow.maxFileSizeMb || 25) * 1024 * 1024;
      if (file.size > maxBytes) {
        removeUploadFileIfExists(file.filename);
        res.status(400).json({ error: `Fichier trop volumineux (max ${settingsRow.maxFileSizeMb} Mo).` });
        return;
      }

      const originalName = clampStr(file.originalname, 200) || 'document';
      const ext = originalName.includes('.') ? originalName.split('.').pop()!.toLowerCase().slice(0, 20) : '';
      const allowedExts = settingsRow.allowedExtensions
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean);
      if (allowedExts.length > 0 && ext && !allowedExts.includes(ext)) {
        removeUploadFileIfExists(file.filename);
        res.status(400).json({ error: `Extension .${ext} non autorisée.` });
        return;
      }

      const folderIdRaw = parsePositiveInt(req.body?.folder_id);
      let validFolderId: number | null = null;
      if (folderIdRaw) {
        const [f] = await db
          .select({ id: folders.id })
          .from(folders)
          .where(and(eq(folders.id, folderIdRaw), eq(folders.userId, dbUser.id)))
          .limit(1);
        if (f) validFolderId = f.id;
      }

      const [created] = await db
        .insert(documents)
        .values({
          userId: dbUser.id,
          subjectId,
          folderId: validFolderId,
          originalName,
          displayName: clampStr(req.body?.display_name || originalName, 200) || originalName,
          storageFilename: file.filename,
          mimeType: clampStr(file.mimetype || 'application/octet-stream', 120),
          extension: ext,
          sizeBytes: Math.max(0, Math.floor(file.size)),
          description: clampStr(req.body?.description || '', 500),
        })
        .returning();

      res.json(toDocument(created));
    } catch (error) {
      if (req.file) removeUploadFileIfExists(req.file.filename);
      console.error('POST /api/subjects/:id/documents failed:', error);
      res.status(500).json({ error: 'Envoi du document impossible.' });
    }
  }
);

studentAcademicsRouter.patch('/documents/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const patch: Partial<typeof documents.$inferInsert> = { updatedAt: new Date() };
    if (typeof req.body?.display_name === 'string') patch.displayName = clampStr(req.body.display_name, 200);
    if (typeof req.body?.description === 'string') patch.description = clampStr(req.body.description, 500);
    if (req.body?.folder_id !== undefined) {
      patch.folderId = parsePositiveInt(req.body.folder_id);
    }
    if (req.body?.is_important !== undefined) patch.isImportant = req.body.is_important ? 1 : 0;

    const updated = await db
      .update(documents)
      .set(patch)
      .where(and(eq(documents.id, id), eq(documents.userId, req.dbUser!.id)))
      .returning({ id: documents.id });
    if (updated.length === 0) {
      res.status(404).json({ error: 'Document introuvable.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('PATCH /api/documents/:id failed:', error);
    res.status(500).json({ error: 'Mise à jour impossible.' });
  }
});

studentAcademicsRouter.delete('/documents/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const [deleted] = await db
      .delete(documents)
      .where(and(eq(documents.id, id), eq(documents.userId, req.dbUser!.id)))
      .returning();
    if (!deleted) {
      res.status(404).json({ error: 'Document introuvable.' });
      return;
    }
    if (deleted.storageFilename) {
      removeUploadFileIfExists(deleted.storageFilename);
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/documents/:id failed:', error);
    res.status(500).json({ error: 'Suppression impossible.' });
  }
});

studentAcademicsRouter.get('/documents/:id/download', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const [docRow] = await db
      .select()
      .from(documents)
      .where(and(eq(documents.id, id), eq(documents.userId, req.dbUser!.id)))
      .limit(1);
    if (!docRow || !docRow.storageFilename) {
      res.status(404).json({ error: 'Fichier introuvable.' });
      return;
    }
    const fullPath = safeResolveUploadPath(docRow.storageFilename);
    if (!fullPath || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Fichier indisponible sur le serveur.' });
      return;
    }
    res.setHeader('Content-Type', docRow.mimeType || 'application/octet-stream');
    const inline = req.query.inline === '1';
    const safeName = (docRow.displayName || docRow.originalName || 'document').replace(/["\r\n]/g, '_');
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${safeName}"`);
    fs.createReadStream(fullPath).pipe(res);
  } catch (error) {
    console.error('GET /api/documents/:id/download failed:', error);
    res.status(500).json({ error: 'Téléchargement impossible.' });
  }
});

// ---------- VIDEOS ----------
studentAcademicsRouter.get('/subjects/:id/videos', async (req: AuthRequest, res) => {
  try {
    const subjectId = parsePositiveInt(req.params.id);
    if (!subjectId) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const rows = await db
      .select()
      .from(videos)
      .where(and(eq(videos.subjectId, subjectId), eq(videos.userId, req.dbUser!.id)))
      .orderBy(desc(videos.createdAt));
    res.json(rows.map(toVideo));
  } catch (error) {
    console.error('GET /api/subjects/:id/videos failed:', error);
    res.status(500).json({ error: 'Impossible de charger les vidéos.' });
  }
});

studentAcademicsRouter.post(
  '/subjects/:id/videos',
  upload.single('file'),
  async (req: AuthRequest, res) => {
    try {
      const dbUser = req.dbUser!;
      const subjectId = parsePositiveInt(req.params.id);
      if (!subjectId) {
        if (req.file) removeUploadFileIfExists(req.file.filename);
        res.status(400).json({ error: 'Identifiant invalide.' });
        return;
      }

      const [sub] = await db
        .select({ id: subjects.id })
        .from(subjects)
        .where(and(eq(subjects.id, subjectId), eq(subjects.userId, dbUser.id)))
        .limit(1);
      if (!sub) {
        if (req.file) removeUploadFileIfExists(req.file.filename);
        res.status(404).json({ error: 'Matière introuvable.' });
        return;
      }

      if (req.file) {
        const [created] = await db
          .insert(videos)
          .values({
            userId: dbUser.id,
            subjectId,
            title: clampStr(req.body?.title || req.file.originalname, 180) || 'Vidéo',
            description: clampStr(req.body?.description || '', 600),
            sourceType: 'upload',
            url: '',
            storageFilename: req.file.filename,
            mimeType: clampStr(req.file.mimetype || 'video/mp4', 120),
            platform: 'Vidéo hébergée',
            thumbnailUrl: '',
            category: clampStr(req.body?.category || 'Cours', 60) || 'Cours',
            sizeBytes: Math.max(0, Math.floor(req.file.size)),
          })
          .returning();
        res.json(toVideo(created));
        return;
      }

      const url = clampStr(req.body?.url, 1000);
      const { platform, thumbnailUrl } = detectVideoPlatform(url);
      const [created] = await db
        .insert(videos)
        .values({
          userId: dbUser.id,
          subjectId,
          title: clampStr(req.body?.title, 180) || 'Vidéo',
          description: clampStr(req.body?.description, 600),
          sourceType: 'url',
          url,
          platform,
          thumbnailUrl,
          category: clampStr(req.body?.category || 'Cours', 60) || 'Cours',
          sizeBytes: 0,
        })
        .returning();
      res.json(toVideo(created));
    } catch (error) {
      if (req.file) removeUploadFileIfExists(req.file.filename);
      console.error('POST /api/subjects/:id/videos failed:', error);
      res.status(500).json({ error: 'Ajout de la vidéo impossible.' });
    }
  }
);

studentAcademicsRouter.delete('/videos/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const [deleted] = await db
      .delete(videos)
      .where(and(eq(videos.id, id), eq(videos.userId, req.dbUser!.id)))
      .returning();
    if (!deleted) {
      res.status(404).json({ error: 'Vidéo introuvable.' });
      return;
    }
    if (deleted.storageFilename) {
      removeUploadFileIfExists(deleted.storageFilename);
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/videos/:id failed:', error);
    res.status(500).json({ error: 'Suppression impossible.' });
  }
});

studentAcademicsRouter.get('/videos/:id/stream', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const [vidRow] = await db
      .select()
      .from(videos)
      .where(and(eq(videos.id, id), eq(videos.userId, req.dbUser!.id)))
      .limit(1);
    if (!vidRow || !vidRow.storageFilename) {
      res.status(404).json({ error: 'Vidéo introuvable.' });
      return;
    }
    const fullPath = safeResolveUploadPath(vidRow.storageFilename);
    if (!fullPath || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Vidéo indisponible sur le serveur.' });
      return;
    }
    res.setHeader('Content-Type', vidRow.mimeType || 'video/mp4');
    fs.createReadStream(fullPath).pipe(res);
  } catch (error) {
    console.error('GET /api/videos/:id/stream failed:', error);
    res.status(500).json({ error: 'Lecture impossible.' });
  }
});

// ---------- SAVED LINKS ----------
studentAcademicsRouter.get('/subjects/:id/links', async (req: AuthRequest, res) => {
  try {
    const subjectId = parsePositiveInt(req.params.id);
    if (!subjectId) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const rows = await db
      .select()
      .from(savedLinks)
      .where(and(eq(savedLinks.subjectId, subjectId), eq(savedLinks.userId, req.dbUser!.id)))
      .orderBy(desc(savedLinks.createdAt));
    res.json(rows.map(toSavedLink));
  } catch (error) {
    console.error('GET /api/subjects/:id/links failed:', error);
    res.status(500).json({ error: 'Impossible de charger les liens.' });
  }
});

studentAcademicsRouter.post('/subjects/:id/links', async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const subjectId = parsePositiveInt(req.params.id);
    const url = clampStr(req.body?.url, 1000);
    if (!subjectId || url.length < 4) {
      res.status(400).json({ error: 'URL invalide.' });
      return;
    }
    const [sub] = await db
      .select({ id: subjects.id })
      .from(subjects)
      .where(and(eq(subjects.id, subjectId), eq(subjects.userId, dbUser.id)))
      .limit(1);
    if (!sub) {
      res.status(404).json({ error: 'Matière introuvable.' });
      return;
    }

    const [created] = await db
      .insert(savedLinks)
      .values({
        userId: dbUser.id,
        subjectId,
        title: clampStr(req.body?.title, 180) || 'Lien',
        url,
        description: clampStr(req.body?.description, 600),
        category: clampStr(req.body?.category || 'Ressource', 60) || 'Ressource',
        domain: clampStr(extractDomain(url), 120),
      })
      .returning();

    res.json(toSavedLink(created));
  } catch (error) {
    console.error('POST /api/subjects/:id/links failed:', error);
    res.status(500).json({ error: 'Ajout du lien impossible.' });
  }
});

studentAcademicsRouter.patch('/links/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const patch: Partial<typeof savedLinks.$inferInsert> = { updatedAt: new Date() };
    if (typeof req.body?.title === 'string') patch.title = clampStr(req.body.title, 180);
    if (typeof req.body?.url === 'string') {
      const u = clampStr(req.body.url, 1000);
      patch.url = u;
      patch.domain = clampStr(extractDomain(u), 120);
    }
    if (typeof req.body?.description === 'string') patch.description = clampStr(req.body.description, 600);
    if (typeof req.body?.category === 'string') patch.category = clampStr(req.body.category, 60);

    const updated = await db
      .update(savedLinks)
      .set(patch)
      .where(and(eq(savedLinks.id, id), eq(savedLinks.userId, req.dbUser!.id)))
      .returning({ id: savedLinks.id });
    if (updated.length === 0) {
      res.status(404).json({ error: 'Lien introuvable.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('PATCH /api/links/:id failed:', error);
    res.status(500).json({ error: 'Mise à jour impossible.' });
  }
});

studentAcademicsRouter.delete('/links/:id', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    const deleted = await db
      .delete(savedLinks)
      .where(and(eq(savedLinks.id, id), eq(savedLinks.userId, req.dbUser!.id)))
      .returning({ id: savedLinks.id });
    if (deleted.length === 0) {
      res.status(404).json({ error: 'Lien introuvable.' });
      return;
    }
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE /api/links/:id failed:', error);
    res.status(500).json({ error: 'Suppression impossible.' });
  }
});

// ---------- FAVORITES ----------
studentAcademicsRouter.get('/favorites', async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const [subRows, noteRows, docRows, unitRows, semRows] = await Promise.all([
      db.select().from(subjects).where(eq(subjects.userId, dbUser.id)),
      db.select().from(notes).where(and(eq(notes.userId, dbUser.id), eq(notes.isPinned, 1), eq(notes.isArchived, 0))),
      db.select().from(documents).where(and(eq(documents.userId, dbUser.id), eq(documents.isImportant, 1))),
      db.select().from(teachingUnits).where(eq(teachingUnits.userId, dbUser.id)),
      db.select().from(semesters).where(eq(semesters.userId, dbUser.id)),
    ]);

    const unitMap = new Map(unitRows.map((u) => [u.id, u]));
    const semMap = new Map(semRows.map((s) => [s.id, s]));

    const allSubs = subRows.map((s) => {
      const tu = unitMap.get(s.teachingUnitId);
      const sem = tu ? semMap.get(tu.semesterId) : undefined;
      return {
        ...toSubject(s),
        tu_code: tu?.code || '',
        semester_name: sem?.name || '',
      };
    });
    const subMap = new Map(allSubs.map((s) => [s.id, s]));

    res.json({
      subjects: allSubs.filter((s) => s.is_favorite === 1 && s.is_archived === 0),
      pinnedNotes: noteRows.map((n) => ({
        ...toNote(n),
        subject_name: subMap.get(n.subjectId)?.name || 'Matière',
        subject_color: subMap.get(n.subjectId)?.color || '#2563EB',
      })),
      importantDocuments: docRows.map((d) => ({
        ...toDocument(d),
        subject_name: subMap.get(d.subjectId)?.name || 'Matière',
      })),
    });
  } catch (error) {
    console.error('GET /api/favorites failed:', error);
    res.status(500).json({ error: 'Impossible de charger vos favoris.' });
  }
});

// ---------- GLOBAL SEARCH ----------
studentAcademicsRouter.get('/search', async (req: AuthRequest, res) => {
  try {
    const dbUser = req.dbUser!;
    const qStr = clampStr(req.query.q, 120).toLowerCase();
    if (!qStr) {
      res.json({ semesters: [], units: [], subjects: [], notes: [], documents: [], videos: [], links: [] });
      return;
    }

    const [semRows, unitRows, subRows, noteRows, docRows, vidRows, linkRows] = await Promise.all([
      db.select().from(semesters).where(eq(semesters.userId, dbUser.id)),
      db.select().from(teachingUnits).where(eq(teachingUnits.userId, dbUser.id)),
      db.select().from(subjects).where(eq(subjects.userId, dbUser.id)),
      db.select().from(notes).where(eq(notes.userId, dbUser.id)),
      db.select().from(documents).where(eq(documents.userId, dbUser.id)),
      db.select().from(videos).where(eq(videos.userId, dbUser.id)),
      db.select().from(savedLinks).where(eq(savedLinks.userId, dbUser.id)),
    ]);

    const semMap = new Map(semRows.map((s) => [s.id, s]));
    const unitMap = new Map(unitRows.map((u) => [u.id, u]));
    const subMap = new Map(subRows.map((s) => [s.id, s]));

    res.json({
      semesters: semRows
        .map(toSemester)
        .filter((s) => `${s.name} ${s.description}`.toLowerCase().includes(qStr)),
      units: unitRows
        .map(toTeachingUnit)
        .filter((u) => `${u.code} ${u.title} ${u.description}`.toLowerCase().includes(qStr)),
      subjects: subRows
        .map(toSubject)
        .filter((s) => `${s.name} ${s.code} ${s.teacher} ${s.description}`.toLowerCase().includes(qStr))
        .map((s) => ({
          ...s,
          semester_name: semMap.get(unitMap.get(s.teaching_unit_id)?.semesterId || 0)?.name || '',
        })),
      notes: noteRows
        .map(toNote)
        .filter((n) => `${n.title} ${n.plain_text} ${n.category}`.toLowerCase().includes(qStr))
        .map((n) => ({ ...n, subject_name: subMap.get(n.subject_id)?.name || '' })),
      documents: docRows
        .map(toDocument)
        .filter((d) => `${d.display_name} ${d.description} ${d.extension}`.toLowerCase().includes(qStr))
        .map((d) => ({ ...d, subject_name: subMap.get(d.subject_id)?.name || '' })),
      videos: vidRows
        .map(toVideo)
        .filter((v) => `${v.title} ${v.description} ${v.platform}`.toLowerCase().includes(qStr))
        .map((v) => ({ ...v, subject_name: subMap.get(v.subject_id)?.name || '' })),
      links: linkRows
        .map(toSavedLink)
        .filter((l) => `${l.title} ${l.url} ${l.description} ${l.domain}`.toLowerCase().includes(qStr))
        .map((l) => ({ ...l, subject_name: subMap.get(l.subject_id)?.name || '' })),
    });
  } catch (error) {
    console.error('GET /api/search failed:', error);
    res.status(500).json({ error: 'Recherche impossible.' });
  }
});

// ---------- NOTIFICATIONS ----------
studentAcademicsRouter.get('/notifications', async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.dbUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(100);
    const items = rows.map(toNotification);
    res.json({
      items,
      unreadCount: items.filter((n) => n.is_read === 0).length,
    });
  } catch (error) {
    console.error('GET /api/notifications failed:', error);
    res.status(500).json({ error: 'Impossible de charger les notifications.' });
  }
});

studentAcademicsRouter.patch('/notifications/:id/read', async (req: AuthRequest, res) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Identifiant invalide.' });
      return;
    }
    await db
      .update(notifications)
      .set({ isRead: 1, updatedAt: new Date() })
      .where(and(eq(notifications.id, id), eq(notifications.userId, req.dbUser!.id)));
    res.json({ ok: true });
  } catch (error) {
    console.error('PATCH /api/notifications/:id/read failed:', error);
    res.status(500).json({ error: 'Action impossible.' });
  }
});

studentAcademicsRouter.post('/notifications/read-all', async (req: AuthRequest, res) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: 1, updatedAt: new Date() })
      .where(and(eq(notifications.userId, req.dbUser!.id), eq(notifications.isRead, 0)));
    res.json({ ok: true });
  } catch (error) {
    console.error('POST /api/notifications/read-all failed:', error);
    res.status(500).json({ error: 'Action impossible.' });
  }
});

studentAcademicsRouter.post('/notifications/push-subscription', async (req: AuthRequest, res) => {
  try {
    await createNotification({
      userId: req.dbUser!.id,
      type: 'system',
      title: 'Notifications activées',
      message: 'Vos préférences de rappel SORA sont enregistrées.',
      linkUrl: '/app/notifications',
    });
    res.json({ ok: true });
  } catch (error) {
    console.error('POST /api/notifications/push-subscription failed:', error);
    res.status(500).json({ error: 'Enregistrement impossible.' });
  }
});
