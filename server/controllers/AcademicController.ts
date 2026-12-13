import type { Response } from 'express';
import { z } from 'zod';
import { AcademicModel } from '../models/AcademicModel.ts';
import { createNotification, logActivity } from '../models/database.ts';
import { parsePositiveIntId, type AuthedRequest } from '../middlewares/authMiddleware.ts';

const yearSchema = z.object({
  label: z.string().trim().min(2).max(80),
  start_date: z.string().max(32).optional().default(''),
  end_date: z.string().max(32).optional().default(''),
  is_current: z.boolean().optional().default(false),
  is_archived: z.boolean().optional().default(false),
});

const semesterSchema = z.object({
  academic_year_id: z.coerce.number().int().positive(),
  name: z.string().trim().min(2).max(100),
  description: z.string().max(400).optional().default(''),
  period_start: z.string().max(32).optional().default(''),
  period_end: z.string().max(32).optional().default(''),
  is_archived: z.boolean().optional().default(false),
});

const updateSemesterSchema = semesterSchema.omit({ academic_year_id: true }).partial();

const tuSchema = z.object({
  semester_id: z.coerce.number().int().positive(),
  code: z.string().trim().min(1).max(40),
  title: z.string().trim().min(2).max(140),
  description: z.string().max(400).optional().default(''),
  coefficient: z.union([z.coerce.number().min(0).max(100), z.null(), z.literal('')]).optional(),
  credits: z.union([z.coerce.number().min(0).max(120), z.null(), z.literal('')]).optional(),
});

const updateTuSchema = tuSchema.omit({ semester_id: true }).partial();

const subjectSchema = z.object({
  teaching_unit_id: z.coerce.number().int().positive(),
  name: z.string().trim().min(2).max(140),
  code: z.string().max(40).optional().default(''),
  description: z.string().max(600).optional().default(''),
  teacher: z.string().max(120).optional().default(''),
  coefficient: z.union([z.coerce.number().min(0).max(100), z.null(), z.literal('')]).optional(),
  credits: z.union([z.coerce.number().min(0).max(120), z.null(), z.literal('')]).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().default('#2563EB'),
  icon: z.string().max(40).optional().default('BookOpen'),
  is_favorite: z.boolean().optional(),
  is_archived: z.boolean().optional(),
});

const updateSubjectSchema = subjectSchema.omit({ teaching_unit_id: true }).partial();

export const AcademicController = {
  getDashboard(req: AuthedRequest, res: Response) {
    res.json(AcademicModel.getDashboardData(req.user!.id));
  },

  getTree(req: AuthedRequest, res: Response) {
    res.json(AcademicModel.getAcademicTree(req.user!.id, req.query.archived === 'true'));
  },

  createYear(req: AuthedRequest, res: Response) {
    const parsed = yearSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données invalides pour l’année académique.' });
    const userId = req.user!.id;
    const { id, record } = AcademicModel.createYear(userId, parsed.data);

    logActivity({
      userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'create',
      entityType: 'academic_year',
      entityId: id,
      details: `Création de l'année académique ${parsed.data.label}`,
    });
    res.status(201).json(record);
  },

  updateYear(req: AuthedRequest, res: Response) {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const userId = req.user!.id;
    const existing = AcademicModel.findYear(id, userId);
    if (!existing) return res.status(404).json({ error: 'Année académique introuvable.' });

    const parsed = yearSchema.partial().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });

    const updated = AcademicModel.updateYear(id, userId, existing, parsed.data);
    logActivity({
      userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'update',
      entityType: 'academic_year',
      entityId: id,
      details: `Mise à jour de l'année ${parsed.data.label ?? existing.label}`,
    });
    res.json(updated);
  },

  deleteYear(req: AuthedRequest, res: Response) {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const userId = req.user!.id;
    if (!AcademicModel.deleteYear(id, userId)) return res.status(404).json({ error: 'Année académique introuvable.' });
    logActivity({
      userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'delete',
      entityType: 'academic_year',
      entityId: id,
      details: 'Suppression d’une année académique',
    });
    res.json({ deleted: true });
  },

  createSemester(req: AuthedRequest, res: Response) {
    const parsed = semesterSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données invalides pour le semestre.' });
    const userId = req.user!.id;
    if (!AcademicModel.findYear(parsed.data.academic_year_id, userId)) {
      return res.status(404).json({ error: 'Année académique introuvable.' });
    }

    const { id, record } = AcademicModel.createSemester(userId, parsed.data);
    logActivity({
      userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'create',
      entityType: 'semester',
      entityId: id,
      details: `Création du semestre ${parsed.data.name}`,
    });
    createNotification({
      userId,
      type: 'semester',
      title: 'Nouveau semestre créé',
      message: `Le semestre « ${parsed.data.name} » a été ajouté à votre parcours.`,
      linkUrl: '/app/academics',
    });
    res.status(201).json(record);
  },

  updateSemester(req: AuthedRequest, res: Response) {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const userId = req.user!.id;
    const existing = AcademicModel.findSemester(id, userId);
    if (!existing) return res.status(404).json({ error: 'Semestre introuvable.' });

    const parsed = updateSemesterSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });

    res.json(AcademicModel.updateSemester(id, userId, existing, parsed.data));
  },

  deleteSemester(req: AuthedRequest, res: Response) {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const userId = req.user!.id;
    if (!AcademicModel.deleteSemester(id, userId)) return res.status(404).json({ error: 'Semestre introuvable.' });
    logActivity({
      userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'delete',
      entityType: 'semester',
      entityId: id,
      details: 'Suppression d’un semestre',
    });
    res.json({ deleted: true });
  },

  createUnit(req: AuthedRequest, res: Response) {
    const parsed = tuSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données invalides pour l’UE.' });
    const userId = req.user!.id;
    if (!AcademicModel.findSemester(parsed.data.semester_id, userId)) {
      return res.status(404).json({ error: 'Semestre introuvable.' });
    }

    const coeff = parsed.data.coefficient === '' || parsed.data.coefficient === undefined ? null : parsed.data.coefficient;
    const cred = parsed.data.credits === '' || parsed.data.credits === undefined ? null : parsed.data.credits;
    const { id, record } = AcademicModel.createTeachingUnit(userId, {
      ...parsed.data,
      coefficient: coeff,
      credits: cred,
    });

    logActivity({
      userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'create',
      entityType: 'teaching_unit',
      entityId: id,
      details: `Ajout de l'UE ${parsed.data.code} — ${parsed.data.title}`,
    });
    res.status(201).json(record);
  },

  updateUnit(req: AuthedRequest, res: Response) {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const userId = req.user!.id;
    const existing = AcademicModel.findTeachingUnit(id, userId);
    if (!existing) return res.status(404).json({ error: 'UE introuvable.' });

    const parsed = updateTuSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });

    const coeff = parsed.data.coefficient === undefined ? undefined : parsed.data.coefficient === '' ? null : parsed.data.coefficient;
    const cred = parsed.data.credits === undefined ? undefined : parsed.data.credits === '' ? null : parsed.data.credits;

    res.json(AcademicModel.updateTeachingUnit(id, userId, existing, { ...parsed.data, coefficient: coeff, credits: cred }));
  },

  deleteUnit(req: AuthedRequest, res: Response) {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant invalide.' });
    const userId = req.user!.id;
    if (!AcademicModel.deleteTeachingUnit(id, userId)) return res.status(404).json({ error: 'UE introuvable.' });
    res.json({ deleted: true });
  },

  createSubject(req: AuthedRequest, res: Response) {
    const parsed = subjectSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données invalides pour la matière.' });
    const userId = req.user!.id;
    if (!AcademicModel.findTeachingUnit(parsed.data.teaching_unit_id, userId)) {
      return res.status(404).json({ error: 'Unité d’enseignement introuvable.' });
    }

    const coeff = parsed.data.coefficient === '' || parsed.data.coefficient === undefined ? null : parsed.data.coefficient;
    const cred = parsed.data.credits === '' || parsed.data.credits === undefined ? null : parsed.data.credits;
    const { id, record } = AcademicModel.createSubject(userId, {
      ...parsed.data,
      coefficient: coeff,
      credits: cred,
      is_favorite: Boolean(parsed.data.is_favorite),
    });

    logActivity({
      userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'create',
      entityType: 'subject',
      entityId: id,
      details: `Ajout de la matière ${parsed.data.name}`,
    });
    createNotification({
      userId,
      type: 'subject',
      title: 'Nouvelle matière ajoutée',
      message: `L'espace de travail « ${parsed.data.name} » est prêt.`,
      linkUrl: `/app/subjects/${id}`,
    });
    res.status(201).json(record);
  },

  getSubject(req: AuthedRequest, res: Response) {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant de matière invalide.' });
    const detail = AcademicModel.getSubjectDetail(id, req.user!.id);
    if (!detail) return res.status(404).json({ error: 'Matière introuvable.' });
    res.json(detail);
  },

  updateSubject(req: AuthedRequest, res: Response) {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant de matière invalide.' });
    const userId = req.user!.id;
    const existing = AcademicModel.findSubject(id, userId);
    if (!existing) return res.status(404).json({ error: 'Matière introuvable.' });

    const parsed = updateSubjectSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Données invalides.' });

    const coeff = parsed.data.coefficient === undefined ? undefined : parsed.data.coefficient === '' ? null : parsed.data.coefficient;
    const cred = parsed.data.credits === undefined ? undefined : parsed.data.credits === '' ? null : parsed.data.credits;

    res.json(AcademicModel.updateSubject(id, userId, existing, { ...parsed.data, coefficient: coeff, credits: cred }));
  },

  deleteSubject(req: AuthedRequest, res: Response) {
    const id = parsePositiveIntId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Identifiant de matière invalide.' });
    const userId = req.user!.id;
    if (!AcademicModel.deleteSubject(id, userId)) return res.status(404).json({ error: 'Matière introuvable.' });
    logActivity({
      userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleSlug,
      action: 'delete',
      entityType: 'subject',
      entityId: id,
      details: 'Suppression d’une matière',
    });
    res.json({ deleted: true });
  },
};
