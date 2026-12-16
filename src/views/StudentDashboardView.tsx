import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  FilePlus2,
  FolderPlus,
  Layers,
  Link2,
  NotebookPen,
  PlaySquare,
  Plus,
  Star,
} from 'lucide-react';
import { apiRequest } from '../models/apiClient';
import { useAuth } from '../controllers/AuthController';
import { formatBytes, formatDateTime } from '../lib/utils';
import type { AcademicProfile, ActivityLogItem, Subject } from '../models/sora';
import { Button, EmptyState, Modal, Select, SkeletonRows } from './components/ui/primitives';

interface DashboardResponse {
  profile: AcademicProfile | null;
  counts: {
    years: number;
    semesters: number;
    teaching_units: number;
    subjects: number;
    notes: number;
    documents: number;
    videos: number;
    links: number;
  };
  favoriteSubjects: Subject[];
  recentSubjects: Subject[];
  recentActivities: ActivityLogItem[];
  quota: { quota_bytes: number; used_bytes: number };
  announcement: string;
}

export function StudentDashboardPage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const [quickPicker, setQuickPicker] = useState<null | 'notes' | 'documents' | 'videos' | 'links'>(null);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');

  const { data, isLoading, error } = useQuery({
    queryKey: ['student-dashboard'],
    queryFn: () => apiRequest<DashboardResponse>('/api/dashboard', { cacheKey: 'student-dashboard' }),
  });

  const { data: treeData } = useQuery({
    queryKey: ['academics-tree', false],
    queryFn: () => apiRequest<{ subjects: Subject[] }>('/api/academics/tree', { cacheKey: 'academics-tree' }),
  });

  const allSubjects = treeData?.subjects || [];
  const usedPct = data?.quota?.quota_bytes
    ? Math.min(100, Math.round((data.quota.used_bytes / data.quota.quota_bytes) * 100))
    : 0;

  const openResourceShortcut = (tab: 'notes' | 'documents' | 'videos' | 'links') => {
    if (allSubjects.length === 0) {
      navigate('/app/academics?action=subject');
      return;
    }
    if (allSubjects.length === 1) {
      navigate(`/app/subjects/${allSubjects[0].id}?tab=${tab}`);
      return;
    }
    setSelectedSubjectId(String(allSubjects[0].id));
    setQuickPicker(tab);
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="h-24 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/60" />
        <SkeletonRows count={4} />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
        Impossible de charger votre tableau de bord pour le moment.
      </div>
    );
  }

  const p = data?.profile || profile;
  const c = data?.counts;

  return (
    <div className="space-y-8">
      {/* Platform Announcement if set by admin */}
      {data?.announcement && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-sm text-blue-950 dark:border-blue-800/60 dark:bg-blue-950/40 dark:text-blue-100">
          <span className="font-semibold">Annonce SORA :</span> {data.announcement}
        </div>
      )}

      {/* Welcome Header */}
      <div className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-end sm:pb-6 dark:border-slate-800">
        <div className="min-w-0">
          <p className="break-words text-xs font-medium text-slate-500 dark:text-slate-400">
            {p?.institution_name || 'Espace universitaire'} · {p?.study_level || 'Étudiant'} · {p?.field_of_study || 'Parcours'} ·{' '}
            {p?.current_academic_year || '2026-2027'}
          </p>
          <h1 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-[#0B162C] dark:text-white sm:text-3xl">
            Bonjour, {user?.firstName}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Voici l’état de ton organisation académique et tes accès rapides.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <Link to="/app/notes" className="w-full sm:w-auto">
            <Button variant="outline" size="md" className="w-full whitespace-nowrap sm:w-auto">
              <NotebookPen className="h-4 w-4" />
              Mes notes
            </Button>
          </Link>
          <Link to="/app/academics" className="w-full sm:w-auto">
            <Button variant="primary" size="md" className="w-full whitespace-nowrap sm:w-auto">
              <Plus className="h-4 w-4" />
              Gérer mon parcours
            </Button>
          </Link>
        </div>
      </div>

      {/* 4-column Tabular Metrics */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {[
          { label: 'Semestres', value: c?.semesters ?? 0, sub: `${c?.years ?? 0} année${(c?.years ?? 0) > 1 ? 's' : ''}` },
          { label: 'Unités (UE)', value: c?.teaching_units ?? 0, sub: 'Structurées' },
          { label: 'Matières', value: c?.subjects ?? 0, sub: `${c?.notes ?? 0} note${(c?.notes ?? 0) > 1 ? 's' : ''}` },
          { label: 'Documents', value: c?.documents ?? 0, sub: `${c?.videos ?? 0} vidéos · ${c?.links ?? 0} liens` },
        ].map((metric) => (
          <div
            key={metric.label}
            className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-[#0D1526]"
          >
            <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">{metric.label}</p>
            <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#0B162C] dark:text-white sm:mt-2 sm:text-3xl">
              {metric.value}
            </p>
            <p className="mt-1 truncate text-[11px] text-slate-400 sm:text-xs">{metric.sub}</p>
          </div>
        ))}
      </section>

      {/* 7 Quick Action Shortcuts */}
      <section>
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">Raccourcis rapides</h2>
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-7">
          {[
            { label: 'Créer un semestre', icon: FolderPlus, onClick: () => navigate('/app/academics?action=semester') },
            { label: 'Ajouter une UE', icon: Layers, onClick: () => navigate('/app/academics?action=unit') },
            { label: 'Ajouter une matière', icon: BookOpen, onClick: () => navigate('/app/academics?action=subject') },
            { label: 'Prendre une note', icon: NotebookPen, onClick: () => navigate('/app/notes') },
            { label: 'Ajouter un document', icon: FilePlus2, onClick: () => openResourceShortcut('documents') },
            { label: 'Enregistrer une vidéo', icon: PlaySquare, onClick: () => openResourceShortcut('videos') },
            { label: 'Ajouter un lien', icon: Link2, onClick: () => openResourceShortcut('links') },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className="flex min-h-[76px] flex-col items-start justify-between rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-blue-400 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0D1526] dark:hover:border-blue-600 dark:hover:bg-slate-900 cursor-pointer"
              >
                <Icon className="h-4 w-4 text-accent" />
                <span className="mt-2 text-xs font-medium leading-snug text-slate-800 dark:text-slate-200">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Main Split: Subjects + Recent Activity & Storage */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="min-w-0 space-y-4 lg:col-span-8">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Tes matières récentes & favorites
            </h2>
            <Link to="/app/academics" className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
              Voir tout le parcours
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {(data?.recentSubjects?.length ?? 0) === 0 ? (
            <EmptyState
              title="Aucune matière pour le moment"
              description="Crée ton premier semestre, une unité d’enseignement et tes matières pour ouvrir tes espaces de travail."
              action={
                <Link to="/app/academics?action=semester">
                  <Button variant="primary">Structurer mon semestre</Button>
                </Link>
              }
            />
          ) : (
            <div className="grid gap-3.5 sm:grid-cols-2">
              {data!.recentSubjects.map((sub) => (
                <Link
                  key={sub.id}
                  to={`/app/subjects/${sub.id}`}
                  className="group rounded-xl border border-slate-200 bg-white p-4 transition-colors hover:border-blue-400 dark:border-slate-800 dark:bg-[#0D1526] dark:hover:border-blue-600"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white font-display text-xs font-bold"
                        style={{ backgroundColor: sub.color || '#2563EB' }}
                      >
                        {(sub.code || sub.name).slice(0, 3).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate font-display text-sm font-semibold text-slate-900 group-hover:text-accent dark:text-white">
                          {sub.name}
                        </h3>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {sub.semester_name} · {sub.tu_code}
                        </p>
                      </div>
                    </div>
                    {sub.is_favorite === 1 && <Star className="h-4 w-4 shrink-0 fill-amber-400 text-amber-400" />}
                  </div>

                  <div className="mt-4 flex items-center gap-3 border-t border-slate-100 pt-3 text-xs text-slate-500 tabular-nums dark:border-slate-800 dark:text-slate-400">
                    <span>{sub.notes_count ?? 0} notes</span>
                    <span aria-hidden="true">·</span>
                    <span>{sub.docs_count ?? 0} documents</span>
                    {sub.teacher && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{sub.teacher}</span>
                      </>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        <aside className="min-w-0 space-y-5 lg:col-span-4">
          {/* Storage Quota Card */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1526]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-white">Espace documentaire</span>
              <span className="font-mono tabular-nums text-slate-500">{usedPct}%</span>
            </div>
            <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${usedPct}%`, backgroundColor: usedPct > 85 ? '#DC2626' : 'var(--sora-accent)' }}
              />
            </div>
            <p className="mt-2 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {formatBytes(data?.quota?.used_bytes ?? 0)} utilisés sur {formatBytes(data?.quota?.quota_bytes ?? 524288000)}
            </p>
          </div>

          {/* Recent Activity Feed */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1526]">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">Dernières activités</h2>
            {(data?.recentActivities?.length ?? 0) === 0 ? (
              <p className="mt-3 text-xs text-slate-500">Aucune activité récente enregistrée.</p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {data!.recentActivities.slice(0, 7).map((act) => (
                  <li key={act.id} className="py-2.5 first:pt-0 last:pb-0">
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      {act.details || `${act.action} (${act.entity_type})`}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] tabular-nums text-slate-400">
                      {formatDateTime(act.created_at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      {/* Quick Subject Selector for resource shortcuts */}
      <Modal
        open={quickPicker !== null}
        onClose={() => setQuickPicker(null)}
        title="Choisir une matière"
        description="Sélectionne la matière dans laquelle tu souhaites ajouter cette ressource."
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <Select value={selectedSubjectId} onChange={(e) => setSelectedSubjectId(e.target.value)}>
            {allSubjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} {s.code ? `(${s.code})` : ''}
              </option>
            ))}
          </Select>
          <div className="flex justify-end gap-2.5">
            <Button variant="outline" onClick={() => setQuickPicker(null)}>
              Annuler
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                if (selectedSubjectId && quickPicker) {
                  navigate(`/app/subjects/${selectedSubjectId}?tab=${quickPicker}`);
                  setQuickPicker(null);
                }
              }}
            >
              Ouvrir l’espace
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
