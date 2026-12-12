import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  BookOpen,
  Calendar,
  ChevronRight,
  Edit3,
  FolderPlus,
  Layers,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError } from '../models/apiClient';
import type { AcademicYear, Semester, Subject, TeachingUnit } from '../models/sora';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  FieldLabel,
  Input,
  Modal,
  Select,
  SkeletonRows,
  Textarea,
} from './components/ui/primitives';

interface TreeResponse {
  years: AcademicYear[];
  semesters: Semester[];
  teachingUnits: TeachingUnit[];
  subjects: Subject[];
}

const SUBJECT_COLORS = ['#2563EB', '#7C3AED', '#0B162C', '#16A34A', '#0891B2', '#D97706', '#DC2626', '#4F46E5'];

export function AcademicsPage() {
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [showArchived, setShowArchived] = useState(false);
  const [selectedYearId, setSelectedYearId] = useState<number | null>(null);

  // Modals state
  const [yearModal, setYearModal] = useState<{ open: boolean; editing?: AcademicYear | null }>({ open: false });
  const [semesterModal, setSemesterModal] = useState<{ open: boolean; editing?: Semester | null }>({ open: false });
  const [unitModal, setUnitModal] = useState<{ open: boolean; semesterId?: number; editing?: TeachingUnit | null }>({
    open: false,
  });
  const [subjectModal, setSubjectModal] = useState<{ open: boolean; unitId?: number; editing?: Subject | null }>({
    open: false,
  });
  const [confirmDelete, setConfirmDelete] = useState<{
    open: boolean;
    title: string;
    message: string;
    endpoint: string;
  } | null>(null);

  // Form states
  const [yearForm, setYearForm] = useState({ label: '2026-2027', start_date: '', end_date: '', is_current: true });
  const [semForm, setSemForm] = useState({ academic_year_id: '', name: '', description: '', period_start: '', period_end: '' });
  const [unitForm, setUnitForm] = useState({ semester_id: '', code: '', title: '', description: '', coefficient: '', credits: '' });
  const [subForm, setSubForm] = useState({
    teaching_unit_id: '',
    name: '',
    code: '',
    description: '',
    teacher: '',
    coefficient: '',
    credits: '',
    color: '#2563EB',
  });

  const { data, isLoading } = useQuery({
    queryKey: ['academics-tree', showArchived],
    queryFn: () =>
      apiRequest<TreeResponse>(`/api/academics/tree?archived=${showArchived}`, {
        cacheKey: `academics-tree-${showArchived}`,
      }),
  });

  const years = data?.years || [];
  const activeYearId = selectedYearId ?? years.find((y) => y.is_current === 1)?.id ?? years[0]?.id ?? null;
  const semesters = (data?.semesters || []).filter((s) => s.academic_year_id === activeYearId);
  const allSemesters = data?.semesters || [];
  const units = data?.teachingUnits || [];
  const subjects = data?.subjects || [];

  // Deep-link shortcut handling (?action=semester|unit|subject)
  useEffect(() => {
    const action = searchParams.get('action');
    if (!action || !data) return;
    if (action === 'semester' && activeYearId) {
      setSemForm({ academic_year_id: String(activeYearId), name: '', description: '', period_start: '', period_end: '' });
      setSemesterModal({ open: true, editing: null });
    } else if (action === 'unit' && allSemesters.length > 0) {
      setUnitForm({ semester_id: String(semesters[0]?.id || allSemesters[0].id), code: '', title: '', description: '', coefficient: '', credits: '' });
      setUnitModal({ open: true, editing: null });
    } else if (action === 'subject' && units.length > 0) {
      setSubForm({ teaching_unit_id: String(units[0].id), name: '', code: '', description: '', teacher: '', coefficient: '', credits: '', color: '#2563EB' });
      setSubjectModal({ open: true, editing: null });
    }
    setSearchParams({}, { replace: true });
  }, [searchParams, data, activeYearId, semesters, allSemesters, units, setSearchParams]);

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ['academics-tree'] });
    qc.invalidateQueries({ queryKey: ['student-dashboard'] });
  };

  const deleteMut = useMutation({
    mutationFn: (endpoint: string) => apiRequest(endpoint, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success('Élément supprimé.');
      setConfirmDelete(null);
      invalidateAll();
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Erreur lors de la suppression.'),
  });

  const saveYear = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (yearModal.editing) {
        await apiRequest(`/api/academics/years/${yearModal.editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(yearForm),
        });
        toast.success('Année académique mise à jour.');
      } else {
        const created = await apiRequest<AcademicYear>('/api/academics/years', {
          method: 'POST',
          body: JSON.stringify(yearForm),
        });
        setSelectedYearId(created.id);
        toast.success('Année académique créée.');
      }
      setYearModal({ open: false });
      invalidateAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Erreur.');
    }
  };

  const saveSemester = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (semesterModal.editing) {
        await apiRequest(`/api/academics/semesters/${semesterModal.editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(semForm),
        });
        toast.success('Semestre modifié.');
      } else {
        await apiRequest('/api/academics/semesters', {
          method: 'POST',
          body: JSON.stringify(semForm),
        });
        toast.success('Semestre créé.');
      }
      setSemesterModal({ open: false });
      invalidateAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Erreur.');
    }
  };

  const saveUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (unitModal.editing) {
        await apiRequest(`/api/academics/units/${unitModal.editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(unitForm),
        });
        toast.success('UE mise à jour.');
      } else {
        await apiRequest('/api/academics/units', {
          method: 'POST',
          body: JSON.stringify(unitForm),
        });
        toast.success('Unité d’enseignement ajoutée.');
      }
      setUnitModal({ open: false });
      invalidateAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Erreur.');
    }
  };

  const saveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (subjectModal.editing) {
        await apiRequest(`/api/subjects/${subjectModal.editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(subForm),
        });
        toast.success('Matière modifiée.');
      } else {
        await apiRequest('/api/academics/subjects', {
          method: 'POST',
          body: JSON.stringify(subForm),
        });
        toast.success('Matière ajoutée.');
      }
      setSubjectModal({ open: false });
      invalidateAll();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Erreur.');
    }
  };

  const toggleFavorite = async (sub: Subject) => {
    try {
      await apiRequest(`/api/subjects/${sub.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_favorite: sub.is_favorite !== 1 }),
      });
      invalidateAll();
    } catch {
      toast.error('Action impossible hors connexion.');
    }
  };

  const archiveItem = async (endpoint: string, currentlyArchived: boolean) => {
    try {
      await apiRequest(endpoint, {
        method: 'PATCH',
        body: JSON.stringify({ is_archived: !currentlyArchived }),
      });
      toast.success(currentlyArchived ? 'Élément restauré.' : 'Élément archivé.');
      invalidateAll();
    } catch {
      toast.error('Impossible de modifier le statut d’archive.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end dark:border-slate-800">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Année académique / Semestres / Unités d’enseignement / Matières
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0B162C] dark:text-white">
            Organisation académique
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowArchived((v) => !v)}
          >
            <Archive className="h-3.5 w-3.5" />
            {showArchived ? 'Masquer archives' : 'Voir archives'}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setYearForm({ label: '', start_date: '', end_date: '', is_current: years.length === 0 });
              setYearModal({ open: true, editing: null });
            }}
          >
            <Calendar className="h-3.5 w-3.5" />
            Nouvelle année
          </Button>
          {activeYearId && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setSemForm({ academic_year_id: String(activeYearId), name: '', description: '', period_start: '', period_end: '' });
                setSemesterModal({ open: true, editing: null });
              }}
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Créer un semestre
            </Button>
          )}
        </div>
      </div>

      {/* Academic Year Selector Strip */}
      <div className="flex flex-wrap items-center gap-2">
        {years.map((y) => {
          const active = y.id === activeYearId;
          return (
            <div key={y.id} className="flex items-center rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1526]">
              <button
                type="button"
                onClick={() => setSelectedYearId(y.id)}
                className={`px-3.5 py-2 text-xs font-semibold transition-colors rounded-l-lg cursor-pointer ${
                  active
                    ? 'bg-[#0B162C] text-white dark:bg-blue-600'
                    : 'text-slate-700 hover:bg-slate-50 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {y.label}
                {y.is_archived === 1 ? ' (Archivée)' : ''}
              </button>
              <button
                type="button"
                aria-label="Modifier l’année"
                onClick={() => {
                  setYearForm({
                    label: y.label,
                    start_date: y.start_date || '',
                    end_date: y.end_date || '',
                    is_current: y.is_current === 1,
                  });
                  setYearModal({ open: true, editing: y });
                }}
                className="px-2 py-2 text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                aria-label="Archiver l’année"
                onClick={() => archiveItem(`/api/academics/years/${y.id}`, y.is_archived === 1)}
                className="px-2 py-2 text-slate-400 hover:text-amber-600 cursor-pointer"
              >
                <Archive className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {isLoading ? (
        <SkeletonRows count={4} />
      ) : years.length === 0 ? (
        <EmptyState
          title="Commence par créer ton année académique"
          description="Exemple : 2026-2027. Tu pourras ensuite y ajouter tes semestres, tes UE et tes matières."
          action={
            <Button
              variant="primary"
              onClick={() => {
                setYearForm({ label: '2026-2027', start_date: '', end_date: '', is_current: true });
                setYearModal({ open: true, editing: null });
              }}
            >
              Créer une année académique
            </Button>
          }
        />
      ) : semesters.length === 0 ? (
        <EmptyState
          title="Aucun semestre dans cette année"
          description="Ajoute un premier semestre (ex. Semestre 1) pour structurer tes unités d’enseignement."
          action={
            <Button
              variant="primary"
              onClick={() => {
                setSemForm({ academic_year_id: String(activeYearId), name: 'Semestre 1', description: '', period_start: '', period_end: '' });
                setSemesterModal({ open: true, editing: null });
              }}
            >
              Créer mon premier semestre
            </Button>
          }
        />
      ) : (
        <div className="space-y-8">
          {semesters.map((sem) => {
            const semUnits = units.filter((u) => u.semester_id === sem.id);
            return (
              <section
                key={sem.id}
                className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1526]"
              >
                {/* Semester Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3.5 sm:gap-4 sm:px-6 sm:py-4 dark:border-slate-800">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-base font-bold text-[#0B162C] dark:text-white sm:text-lg">{sem.name}</h2>
                      {sem.is_archived === 1 && <span className="text-xs text-amber-600">· Archivé</span>}
                    </div>
                    <p className="mt-0.5 break-words text-xs text-slate-500 dark:text-slate-400">
                      {sem.description || 'Aucune description'}
                      {sem.period_start && sem.period_end ? ` · ${sem.period_start} → ${sem.period_end}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setUnitForm({ semester_id: String(sem.id), code: '', title: '', description: '', coefficient: '', credits: '' });
                        setUnitModal({ open: true, semesterId: sem.id, editing: null });
                      }}
                    >
                      <Layers className="h-3.5 w-3.5" />
                      Ajouter une UE
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Modifier le semestre"
                      onClick={() => {
                        setSemForm({
                          academic_year_id: String(sem.academic_year_id),
                          name: sem.name,
                          description: sem.description || '',
                          period_start: sem.period_start || '',
                          period_end: sem.period_end || '',
                        });
                        setSemesterModal({ open: true, editing: sem });
                      }}
                    >
                      <Edit3 className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Archiver le semestre"
                      onClick={() => archiveItem(`/api/academics/semesters/${sem.id}`, sem.is_archived === 1)}
                    >
                      <Archive className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Supprimer le semestre"
                      onClick={() =>
                        setConfirmDelete({
                          open: true,
                          title: `Supprimer ${sem.name} ?`,
                          message: 'Toutes les UE, matières, notes et ressources associées à ce semestre seront supprimées.',
                          endpoint: `/api/academics/semesters/${sem.id}`,
                        })
                      }
                    >
                      <Trash2 className="h-4 w-4 text-red-500" />
                    </Button>
                  </div>
                </div>

                {/* Teaching Units inside Semester */}
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {semUnits.length === 0 ? (
                    <div className="px-4 py-8 text-center text-sm text-slate-500 sm:px-6">
                      Aucune unité d’enseignement dans ce semestre. Cliquez sur « Ajouter une UE ».
                    </div>
                  ) : (
                    semUnits.map((unit) => {
                      const unitSubjects = subjects.filter((s) => s.teaching_unit_id === unit.id);
                      return (
                        <div key={unit.id} className="px-4 py-4 sm:px-6 sm:py-5">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-sm">
                                <span className="font-mono text-xs font-semibold text-accent">{unit.code}</span>
                                <span className="font-display font-semibold text-slate-900 dark:text-white">
                                  {unit.title}
                                </span>
                                {(unit.coefficient || unit.credits) && (
                                  <span className="text-xs text-slate-400 tabular-nums">
                                    · {unit.coefficient ? `Coeff. ${unit.coefficient}` : ''}
                                    {unit.coefficient && unit.credits ? ' · ' : ''}
                                    {unit.credits ? `${unit.credits} crédits` : ''}
                                  </span>
                                )}
                              </div>
                              {unit.description && (
                                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{unit.description}</p>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  setSubForm({
                                    teaching_unit_id: String(unit.id),
                                    name: '',
                                    code: '',
                                    description: '',
                                    teacher: '',
                                    coefficient: '',
                                    credits: '',
                                    color: '#2563EB',
                                  });
                                  setSubjectModal({ open: true, unitId: unit.id, editing: null });
                                }}
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Ajouter une matière
                              </Button>
                              <button
                                type="button"
                                aria-label="Modifier l’UE"
                                onClick={() => {
                                  setUnitForm({
                                    semester_id: String(unit.semester_id),
                                    code: unit.code,
                                    title: unit.title,
                                    description: unit.description || '',
                                    coefficient: unit.coefficient != null ? String(unit.coefficient) : '',
                                    credits: unit.credits != null ? String(unit.credits) : '',
                                  });
                                  setUnitModal({ open: true, semesterId: unit.semester_id, editing: unit });
                                }}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label="Supprimer l’UE"
                                onClick={() =>
                                  setConfirmDelete({
                                    open: true,
                                    title: `Supprimer ${unit.code} ?`,
                                    message: 'Les matières contenues dans cette UE seront également supprimées.',
                                    endpoint: `/api/academics/units/${unit.id}`,
                                  })
                                }
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Subjects list inside UE */}
                          {unitSubjects.length === 0 ? (
                            <p className="mt-4 text-xs text-slate-400">Aucune matière dans cette UE.</p>
                          ) : (
                            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                              {unitSubjects.map((sub) => (
                                <div
                                  key={sub.id}
                                  className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/50 p-4 transition-colors hover:border-blue-400 hover:bg-white dark:border-slate-800 dark:bg-slate-900/30 dark:hover:border-blue-600 dark:hover:bg-[#0D1526]"
                                >
                                  <div>
                                    <div className="flex items-start justify-between gap-2">
                                      <Link to={`/app/subjects/${sub.id}`} className="flex items-center gap-2.5 min-w-0">
                                        <span
                                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
                                          style={{ backgroundColor: sub.color || '#2563EB' }}
                                        >
                                          <BookOpen className="h-4 w-4" />
                                        </span>
                                        <div className="min-w-0">
                                          <p className="truncate font-display text-sm font-semibold text-slate-900 group-hover:text-accent dark:text-white">
                                            {sub.name}
                                          </p>
                                          <p className="truncate text-[11px] text-slate-500">
                                            {sub.code || 'Matière'}
                                            {sub.teacher ? ` · ${sub.teacher}` : ''}
                                          </p>
                                        </div>
                                      </Link>
                                      <button
                                        type="button"
                                        aria-label="Mettre en favori"
                                        onClick={() => toggleFavorite(sub)}
                                        className="p-1 text-slate-400 hover:text-amber-500 cursor-pointer"
                                      >
                                        <Star
                                          className={`h-4 w-4 ${sub.is_favorite === 1 ? 'fill-amber-400 text-amber-400' : ''}`}
                                        />
                                      </button>
                                    </div>
                                    {sub.description && (
                                      <p className="mt-2 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                                        {sub.description}
                                      </p>
                                    )}
                                  </div>

                                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3 dark:border-slate-800">
                                    <span className="font-mono text-[11px] tabular-nums text-slate-500">
                                      {sub.notes_count ?? 0} notes · {sub.documents_count ?? 0} docs
                                    </span>
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        aria-label="Modifier la matière"
                                        onClick={() => {
                                          setSubForm({
                                            teaching_unit_id: String(sub.teaching_unit_id),
                                            name: sub.name,
                                            code: sub.code || '',
                                            description: sub.description || '',
                                            teacher: sub.teacher || '',
                                            coefficient: sub.coefficient != null ? String(sub.coefficient) : '',
                                            credits: sub.credits != null ? String(sub.credits) : '',
                                            color: sub.color || '#2563EB',
                                          });
                                          setSubjectModal({ open: true, unitId: sub.teaching_unit_id, editing: sub });
                                        }}
                                        className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
                                      >
                                        <Edit3 className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        aria-label="Supprimer la matière"
                                        onClick={() =>
                                          setConfirmDelete({
                                            open: true,
                                            title: `Supprimer ${sub.name} ?`,
                                            message: 'Toutes les notes, documents, vidéos et liens de cette matière seront supprimés.',
                                            endpoint: `/api/subjects/${sub.id}`,
                                          })
                                        }
                                        className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 cursor-pointer"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                      <Link
                                        to={`/app/subjects/${sub.id}`}
                                        className="inline-flex min-h-[32px] items-center gap-0.5 pl-1 text-xs font-semibold text-accent hover:underline"
                                      >
                                        Ouvrir
                                        <ChevronRight className="h-3.5 w-3.5" />
                                      </Link>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Year Modal */}
      <Modal
        open={yearModal.open}
        onClose={() => setYearModal({ open: false })}
        title={yearModal.editing ? 'Modifier l’année académique' : 'Nouvelle année académique'}
      >
        <form onSubmit={saveYear} className="space-y-4">
          <div>
            <FieldLabel>Intitulé (ex. 2026-2027)</FieldLabel>
            <Input required value={yearForm.label} onChange={(e) => setYearForm({ ...yearForm, label: e.target.value })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel optional>Date de début</FieldLabel>
              <Input type="date" value={yearForm.start_date} onChange={(e) => setYearForm({ ...yearForm, start_date: e.target.value })} />
            </div>
            <div>
              <FieldLabel optional>Date de fin</FieldLabel>
              <Input type="date" value={yearForm.end_date} onChange={(e) => setYearForm({ ...yearForm, end_date: e.target.value })} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={yearForm.is_current}
              onChange={(e) => setYearForm({ ...yearForm, is_current: e.target.checked })}
            />
            Définir comme année académique active
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setYearModal({ open: false })}>
              Annuler
            </Button>
            <Button type="submit" variant="primary">
              Enregistrer
            </Button>
          </div>
        </form>
      </Modal>

      {/* Semester Modal */}
      <Modal
        open={semesterModal.open}
        onClose={() => setSemesterModal({ open: false })}
        title={semesterModal.editing ? 'Modifier le semestre' : 'Créer un semestre'}
      >
        <form onSubmit={saveSemester} className="space-y-4">
          <div>
            <FieldLabel>Nom du semestre</FieldLabel>
            <Input
              required
              placeholder="Semestre 1"
              value={semForm.name}
              onChange={(e) => setSemForm({ ...semForm, name: e.target.value })}
            />
          </div>
          <div>
            <FieldLabel optional>Description</FieldLabel>
            <Textarea
              rows={3}
              placeholder="Objectifs et aperçu du semestre..."
              value={semForm.description}
              onChange={(e) => setSemForm({ ...semForm, description: e.target.value })}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel optional>Début de période</FieldLabel>
              <Input type="date" value={semForm.period_start} onChange={(e) => setSemForm({ ...semForm, period_start: e.target.value })} />
            </div>
            <div>
              <FieldLabel optional>Fin de période</FieldLabel>
              <Input type="date" value={semForm.period_end} onChange={(e) => setSemForm({ ...semForm, period_end: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setSemesterModal({ open: false })}>
              Annuler
            </Button>
            <Button type="submit" variant="primary">
              Enregistrer
            </Button>
          </div>
        </form>
      </Modal>

      {/* Unit (UE) Modal */}
      <Modal
        open={unitModal.open}
        onClose={() => setUnitModal({ open: false })}
        title={unitModal.editing ? 'Modifier l’unité d’enseignement' : 'Nouvelle unité d’enseignement (UE)'}
      >
        <form onSubmit={saveUnit} className="space-y-4">
          {!unitModal.editing && (
            <div>
              <FieldLabel>Semestre</FieldLabel>
              <Select
                value={unitForm.semester_id}
                onChange={(e) => setUnitForm({ ...unitForm, semester_id: e.target.value })}
              >
                {allSemesters.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <FieldLabel>Code UE</FieldLabel>
              <Input required placeholder="UE-101" value={unitForm.code} onChange={(e) => setUnitForm({ ...unitForm, code: e.target.value })} />
            </div>
            <div className="sm:col-span-2">
              <FieldLabel>Intitulé</FieldLabel>
              <Input required placeholder="UE Fondamentale" value={unitForm.title} onChange={(e) => setUnitForm({ ...unitForm, title: e.target.value })} />
            </div>
          </div>
          <div>
            <FieldLabel optional>Description</FieldLabel>
            <Textarea rows={2} value={unitForm.description} onChange={(e) => setUnitForm({ ...unitForm, description: e.target.value })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel optional>Coefficient</FieldLabel>
              <Input type="number" step="0.5" value={unitForm.coefficient} onChange={(e) => setUnitForm({ ...unitForm, coefficient: e.target.value })} />
            </div>
            <div>
              <FieldLabel optional>Crédits (ECTS)</FieldLabel>
              <Input type="number" step="0.5" value={unitForm.credits} onChange={(e) => setUnitForm({ ...unitForm, credits: e.target.value })} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setUnitModal({ open: false })}>
              Annuler
            </Button>
            <Button type="submit" variant="primary">
              Enregistrer
            </Button>
          </div>
        </form>
      </Modal>

      {/* Subject Modal */}
      <Modal
        open={subjectModal.open}
        onClose={() => setSubjectModal({ open: false })}
        title={subjectModal.editing ? 'Modifier la matière' : 'Nouvelle matière'}
      >
        <form onSubmit={saveSubject} className="space-y-4">
          {!subjectModal.editing && (
            <div>
              <FieldLabel>Unité d’enseignement</FieldLabel>
              <Select
                value={subForm.teaching_unit_id}
                onChange={(e) => setSubForm({ ...subForm, teaching_unit_id: e.target.value })}
              >
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.code} — {u.title}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <FieldLabel>Nom de la matière</FieldLabel>
              <Input required placeholder="Algorithmique Avancée" value={subForm.name} onChange={(e) => setSubForm({ ...subForm, name: e.target.value })} />
            </div>
            <div>
              <FieldLabel optional>Code</FieldLabel>
              <Input placeholder="INF-204" value={subForm.code} onChange={(e) => setSubForm({ ...subForm, code: e.target.value })} />
            </div>
          </div>
          <div>
            <FieldLabel optional>Enseignant</FieldLabel>
            <Input placeholder="Pr. M. Ndiaye" value={subForm.teacher} onChange={(e) => setSubForm({ ...subForm, teacher: e.target.value })} />
          </div>
          <div>
            <FieldLabel optional>Description</FieldLabel>
            <Textarea rows={2} value={subForm.description} onChange={(e) => setSubForm({ ...subForm, description: e.target.value })} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel optional>Coefficient</FieldLabel>
              <Input type="number" step="0.5" value={subForm.coefficient} onChange={(e) => setSubForm({ ...subForm, coefficient: e.target.value })} />
            </div>
            <div>
              <FieldLabel optional>Crédits</FieldLabel>
              <Input type="number" step="0.5" value={subForm.credits} onChange={(e) => setSubForm({ ...subForm, credits: e.target.value })} />
            </div>
          </div>
          <div>
            <FieldLabel>Couleur d’identification</FieldLabel>
            <div className="flex flex-wrap gap-2">
              {SUBJECT_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setSubForm({ ...subForm, color: hex })}
                  className={`h-7 w-7 rounded-lg transition-transform cursor-pointer ${
                    subForm.color === hex ? 'ring-2 ring-offset-2 ring-blue-500 scale-110' : ''
                  }`}
                  style={{ backgroundColor: hex }}
                  aria-label={`Couleur ${hex}`}
                />
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setSubjectModal({ open: false })}>
              Annuler
            </Button>
            <Button type="submit" variant="primary">
              Enregistrer
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmDelete?.open)}
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => confirmDelete && deleteMut.mutate(confirmDelete.endpoint)}
        title={confirmDelete?.title || 'Confirmer la suppression'}
        message={confirmDelete?.message || ''}
        loading={deleteMut.isPending}
      />
    </div>
  );
}
