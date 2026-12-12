import React from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  FileText,
  LayoutGrid,
  Link2,
  NotebookPen,
  PlaySquare,
  Star,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../models/apiClient';
import { formatBytes, formatDateTime, formatShortDate } from '../lib/utils';
import type { ActivityLogItem, Subject } from '../models/sora';
import { Button, SkeletonRows } from './components/ui/primitives';
import { NotesWorkspace } from './components/subject/NotesWorkspace';
import { DocumentsWorkspace } from './components/subject/DocumentsWorkspace';
import { LinksWorkspace, VideosWorkspace } from './components/subject/VideosLinksWorkspace';

type SubjectTab = 'overview' | 'notes' | 'documents' | 'videos' | 'links';

interface SubjectDetailResponse {
  subject: Subject;
  stats: {
    notes: number;
    documents: number;
    videos: number;
    links: number;
    storage_bytes: number;
  };
  recentActivity: ActivityLogItem[];
}

export function SubjectWorkspacePage() {
  const { id } = useParams();
  const subjectId = Number(id);
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = (searchParams.get('tab') as SubjectTab) || 'overview';

  const { data, isLoading, error } = useQuery({
    queryKey: ['subject-detail', subjectId],
    queryFn: () =>
      apiRequest<SubjectDetailResponse>(`/api/subjects/${subjectId}`, { cacheKey: `subject-${subjectId}` }),
    enabled: Number.isFinite(subjectId),
  });

  const setTab = (tab: SubjectTab) => {
    setSearchParams({ tab }, { replace: true });
  };

  const toggleFavorite = async () => {
    if (!data?.subject) return;
    try {
      await apiRequest(`/api/subjects/${subjectId}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_favorite: data.subject.is_favorite !== 1 }),
      });
      qc.invalidateQueries({ queryKey: ['subject-detail', subjectId] });
      qc.invalidateQueries({ queryKey: ['favorites'] });
      toast.success(data.subject.is_favorite === 1 ? 'Retirée des favoris.' : 'Ajoutée aux favoris.');
    } catch {
      toast.error('Impossible de modifier le favori.');
    }
  };

  if (isLoading) {
    return <SkeletonRows count={5} />;
  }

  if (error || !data?.subject) {
    return (
      <div className="space-y-4">
        <Link to="/app/academics" className="inline-flex items-center gap-1.5 text-xs font-medium text-accent hover:underline">
          <ArrowLeft className="h-3.5 w-3.5" /> Retour au parcours
        </Link>
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          Matière introuvable ou accès refusé.
        </div>
      </div>
    );
  }

  const { subject, stats, recentActivity } = data;

  const TABS: Array<{ id: SubjectTab; label: string; count?: number; icon: typeof LayoutGrid }> = [
    { id: 'overview', label: 'Vue d’ensemble', icon: LayoutGrid },
    { id: 'notes', label: 'Mes notes', count: stats.notes, icon: NotebookPen },
    { id: 'documents', label: 'Mes documents', count: stats.documents, icon: FileText },
    { id: 'videos', label: 'Mes vidéos', count: stats.videos, icon: PlaySquare },
    { id: 'links', label: 'Mes liens', count: stats.links, icon: Link2 },
  ];

  return (
    <div className="space-y-6">
      {/* Contextual Breadcrumb & Subject Identity */}
      <div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Link to="/app/academics" className="hover:text-slate-900 dark:hover:text-white">
            Parcours
          </Link>
          <span>/</span>
          <span>{subject.academic_year_label}</span>
          <span>/</span>
          <span>{subject.semester_name}</span>
          <span>/</span>
          <span>
            {subject.tu_code} {subject.tu_title}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap items-start justify-between gap-3 sm:gap-4">
          <div className="flex min-w-0 items-start gap-3 sm:gap-3.5">
            <span
              className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-xs font-bold text-white sm:h-11 sm:w-11 sm:text-sm"
              style={{ backgroundColor: subject.color || '#2563EB' }}
            >
              {(subject.code || subject.name).slice(0, 3).toUpperCase()}
            </span>
            <div className="min-w-0">
              <h1 className="break-words font-display text-xl font-bold tracking-tight text-[#0B162C] dark:text-white sm:text-2xl">
                {subject.name}
              </h1>
              <p className="mt-0.5 break-words text-xs text-slate-500 dark:text-slate-400">
                {subject.code || 'Matière'}
                {subject.teacher ? ` · ${subject.teacher}` : ''}
                {subject.coefficient ? ` · Coeff. ${subject.coefficient}` : ''}
                {subject.credits ? ` · ${subject.credits} crédits` : ''}
              </p>
            </div>
          </div>

          <Button variant="outline" size="sm" onClick={toggleFavorite} className="shrink-0">
            <Star className={`h-4 w-4 ${subject.is_favorite === 1 ? 'fill-amber-400 text-amber-400' : ''}`} />
            {subject.is_favorite === 1 ? 'En favori' : 'Ajouter aux favoris'}
          </Button>
        </div>
      </div>

      {/* 5-Tab Segmented Navigation */}
      <div className="-mx-3.5 flex items-center gap-1 overflow-x-auto border-b border-slate-200 px-3.5 pb-px no-scrollbar dark:border-slate-800 sm:mx-0 sm:px-0">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTab(tab.id)}
              className={`inline-flex min-h-[44px] items-center gap-2 border-b-2 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors sm:px-4 sm:text-sm cursor-pointer ${
                active
                  ? 'border-blue-600 text-accent'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span className="font-mono text-xs tabular-nums text-slate-400">{tab.count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === 'overview' && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 space-y-6 lg:col-span-8">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#0D1526]">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Présentation de la matière
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {subject.description || 'Aucune description renseignée pour cette matière.'}
              </p>

              <dl className="mt-6 grid gap-4 border-t border-slate-100 pt-5 text-xs sm:grid-cols-3 dark:border-slate-800">
                <div>
                  <dt className="text-slate-400">Unité d’enseignement</dt>
                  <dd className="mt-1 font-medium text-slate-900 dark:text-white">
                    {subject.tu_code} · {subject.tu_title}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">Semestre associé</dt>
                  <dd className="mt-1 font-medium text-slate-900 dark:text-white">
                    {subject.semester_name} ({subject.academic_year_label})
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">Date de création</dt>
                  <dd className="mt-1 font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatShortDate(subject.created_at)}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Resource Stats Cards */}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                { label: 'Notes', val: stats.notes, tab: 'notes' as SubjectTab },
                { label: 'Documents', val: stats.documents, tab: 'documents' as SubjectTab },
                { label: 'Vidéos', val: stats.videos, tab: 'videos' as SubjectTab },
                { label: 'Liens', val: stats.links, tab: 'links' as SubjectTab },
              ].map((st) => (
                <button
                  key={st.label}
                  type="button"
                  onClick={() => setTab(st.tab)}
                  className="rounded-xl border border-slate-200 bg-white p-4 text-left transition-colors hover:border-blue-400 dark:border-slate-800 dark:bg-[#0D1526] cursor-pointer"
                >
                  <p className="text-xs text-slate-500">{st.label}</p>
                  <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#0B162C] dark:text-white">
                    {st.val}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <aside className="min-w-0 space-y-5 lg:col-span-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1526]">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">Stockage de la matière</h3>
              <p className="mt-2 font-mono text-xl font-semibold tabular-nums text-[#0B162C] dark:text-white">
                {formatBytes(stats.storage_bytes)}
              </p>
              <p className="mt-1 text-xs text-slate-500">Cumul des documents déposés dans cet espace.</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1526]">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">Dernières activités</h3>
              {recentActivity.length === 0 ? (
                <p className="mt-3 text-xs text-slate-500">Aucune activité récente dans cette matière.</p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                  {recentActivity.map((act) => (
                    <li key={act.id} className="py-2.5 first:pt-0 last:pb-0">
                      <p className="text-xs text-slate-800 dark:text-slate-200">{act.details}</p>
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
      )}

      {activeTab === 'notes' && <NotesWorkspace subjectId={subjectId} />}
      {activeTab === 'documents' && <DocumentsWorkspace subjectId={subjectId} />}
      {activeTab === 'videos' && <VideosWorkspace subjectId={subjectId} />}
      {activeTab === 'links' && <LinksWorkspace subjectId={subjectId} />}
    </div>
  );
}
