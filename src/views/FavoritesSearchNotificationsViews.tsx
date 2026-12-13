import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  BookOpen,
  CheckCheck,
  ExternalLink,
  FileText,
  FolderKanban,
  Laptop,
  Layers,
  Link2,
  Lock,
  LogOut,
  NotebookPen,
  Palette,
  Pin,
  PlaySquare,
  RefreshCw,
  Search,
  Star,
  Trash2,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError } from '../models/apiClient';
import { useAuth } from '../controllers/AuthController';
import { formatBytes, formatDateTime, formatShortDate, toSafeExternalUrl } from '../lib/utils';
import type { AcademicProfile, AuthUser, NotificationItem, Subject } from '../models/sora';
import { Button, EmptyState, FieldLabel, Input, PWAInstallButton, Select, SkeletonRows, Textarea } from './components/ui/primitives';

// ======================= FAVORITES PAGE =======================
export function FavoritesPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['favorites'],
    queryFn: () =>
      apiRequest<{
        subjects: Subject[];
        pinnedNotes: Array<{
          id: number;
          subject_id: number;
          title: string;
          category: string;
          updated_at: string;
          subject_name: string;
          subject_color: string;
        }>;
        importantDocuments: Array<{
          id: number;
          subject_id: number;
          display_name: string;
          extension: string;
          size_bytes: number;
          created_at: string;
          subject_name: string;
        }>;
      }>('/api/favorites', { cacheKey: 'favorites' }),
  });

  if (isLoading) return <SkeletonRows count={4} />;

  const hasAny =
    (data?.subjects.length || 0) + (data?.pinnedNotes.length || 0) + (data?.importantDocuments.length || 0) > 0;

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C] dark:text-white">
          Favoris & Ressources épinglées
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Retrouve instantanément tes matières prioritaires, notes épinglées et documents clés.
        </p>
      </div>

      {!hasAny ? (
        <EmptyState
          title="Aucun élément en favori"
          description="Clique sur l’étoile d’une matière, épingle une note ou marque un document important pour les retrouver ici."
          action={
            <Link to="/app/academics">
              <Button variant="primary">Explorer mon parcours</Button>
            </Link>
          }
        />
      ) : (
        <>
          {(data?.subjects.length ?? 0) > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Matières favorites</h2>
              <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {data!.subjects.map((sub) => (
                  <Link
                    key={sub.id}
                    to={`/app/subjects/${sub.id}`}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-400 dark:border-slate-800 dark:bg-[#0D1526]"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white font-display text-xs font-bold"
                        style={{ backgroundColor: sub.color || '#2563EB' }}
                      >
                        {(sub.code || sub.name).slice(0, 3).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">{sub.name}</p>
                        <p className="truncate text-xs text-slate-500">
                          {sub.semester_name} · {sub.tu_code}
                        </p>
                      </div>
                    </div>
                    <Star className="h-4 w-4 shrink-0 fill-amber-400 text-amber-400" />
                  </Link>
                ))}
              </div>
            </section>
          )}

          {(data?.pinnedNotes.length ?? 0) > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Notes épinglées</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {data!.pinnedNotes.map((note) => (
                  <Link
                    key={note.id}
                    to={`/app/subjects/${note.subject_id}?tab=notes`}
                    className="flex min-w-0 items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-400 dark:border-slate-800 dark:bg-[#0D1526]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">{note.title}</p>
                      <p className="mt-1 truncate text-xs text-slate-500">
                        {note.subject_name} · {note.category} · {formatDateTime(note.updated_at)}
                      </p>
                    </div>
                    <Pin className="h-4 w-4 shrink-0 text-accent" />
                  </Link>
                ))}
              </div>
            </section>
          )}

          {(data?.importantDocuments.length ?? 0) > 0 && (
            <section className="space-y-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Documents importants</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {data!.importantDocuments.map((doc) => (
                  <Link
                    key={doc.id}
                    to={`/app/subjects/${doc.subject_id}?tab=documents`}
                    className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 hover:border-blue-400 dark:border-slate-800 dark:bg-[#0D1526]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">
                        {doc.display_name}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-xs tabular-nums text-slate-500">
                        {doc.subject_name} · .{doc.extension.toUpperCase()} · {formatBytes(doc.size_bytes)} · {formatShortDate(doc.created_at)}
                      </p>
                    </div>
                    <FileText className="h-4 w-4 shrink-0 text-accent" />
                  </Link>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}

// ======================= GLOBAL SEARCH PAGE =======================
export function GlobalSearchPage() {
  const [query, setQuery] = useState('');

  const { data, isFetching } = useQuery({
    queryKey: ['global-search', query],
    queryFn: () =>
      apiRequest<{
        semesters: Array<{ id: number; name: string; description: string }>;
        units: Array<{ id: number; code: string; title: string }>;
        subjects: Array<{ id: number; name: string; code: string; semester_name: string }>;
        notes: Array<{ id: number; subject_id: number; title: string; category: string; subject_name: string }>;
        documents: Array<{ id: number; subject_id: number; display_name: string; extension: string; subject_name: string }>;
        videos: Array<{ id: number; subject_id: number; title: string; platform: string; subject_name: string }>;
        links: Array<{ id: number; subject_id: number; title: string; url: string; domain: string; subject_name: string }>;
      }>(`/api/search?q=${encodeURIComponent(query)}`),
    enabled: query.trim().length >= 1,
  });

  const totalResults = data
    ? data.semesters.length +
      data.units.length +
      data.subjects.length +
      data.notes.length +
      data.documents.length +
      data.videos.length +
      data.links.length
    : 0;

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C] dark:text-white">
          Recherche globale
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Recherche instantanément dans tes semestres, UE, matières, notes, documents, vidéos et liens.
        </p>

        <div className="relative mt-4 max-w-2xl">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tape un mot-clé (ex. Algorithmique, PDF, Semestre 1, théorème...)"
            className="h-11 pl-10"
          />
        </div>
      </div>

      {!query.trim() ? (
        <EmptyState
          title="Commence ta recherche"
          description="Saisis un titre de cours, un mot dans tes notes, un nom de fichier ou un code d’UE."
        />
      ) : isFetching ? (
        <SkeletonRows count={3} />
      ) : totalResults === 0 ? (
        <EmptyState title="Aucun résultat" description={`Aucune ressource ne correspond à « ${query} ».`} />
      ) : (
        <div className="space-y-6">
          <p className="font-mono text-xs tabular-nums text-slate-500">
            {totalResults} résultat{totalResults > 1 ? 's' : ''} trouvé{totalResults > 1 ? 's' : ''}
          </p>

          {data!.subjects.length > 0 && (
            <section className="space-y-2">
              <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                <BookOpen className="h-4 w-4 text-accent" /> Matières ({data!.subjects.length})
              </h2>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {data!.subjects.map((s) => (
                  <Link
                    key={s.id}
                    to={`/app/subjects/${s.id}`}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 hover:border-blue-400 dark:border-slate-800 dark:bg-[#0D1526]"
                  >
                    <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">{s.name}</p>
                    <p className="text-xs text-slate-500">
                      {s.semester_name} {s.code ? `· ${s.code}` : ''}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {data!.notes.length > 0 && (
            <section className="space-y-2">
              <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                <NotebookPen className="h-4 w-4 text-accent" /> Notes ({data!.notes.length})
              </h2>
              <div className="space-y-2">
                {data!.notes.map((n) => (
                  <Link
                    key={n.id}
                    to={`/app/subjects/${n.subject_id}?tab=notes`}
                    className="block rounded-xl border border-slate-200 bg-white p-3.5 hover:border-blue-400 dark:border-slate-800 dark:bg-[#0D1526]"
                  >
                    <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">{n.title}</p>
                    <p className="text-xs text-slate-500">
                      {n.subject_name} · {n.category}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {data!.documents.length > 0 && (
            <section className="space-y-2">
              <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                <FileText className="h-4 w-4 text-accent" /> Documents ({data!.documents.length})
              </h2>
              <div className="space-y-2">
                {data!.documents.map((d) => (
                  <Link
                    key={d.id}
                    to={`/app/subjects/${d.subject_id}?tab=documents`}
                    className="block rounded-xl border border-slate-200 bg-white p-3.5 hover:border-blue-400 dark:border-slate-800 dark:bg-[#0D1526]"
                  >
                    <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">{d.display_name}</p>
                    <p className="font-mono text-xs text-slate-500">
                      {d.subject_name} · .{d.extension.toUpperCase()}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {data!.videos.length > 0 && (
            <section className="space-y-2">
              <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                <PlaySquare className="h-4 w-4 text-accent" /> Vidéos ({data!.videos.length})
              </h2>
              <div className="space-y-2">
                {data!.videos.map((v) => (
                  <Link
                    key={v.id}
                    to={`/app/subjects/${v.subject_id}?tab=videos`}
                    className="block rounded-xl border border-slate-200 bg-white p-3.5 hover:border-blue-400 dark:border-slate-800 dark:bg-[#0D1526]"
                  >
                    <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">{v.title}</p>
                    <p className="text-xs text-slate-500">
                      {v.subject_name} · {v.platform}
                    </p>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {data!.links.length > 0 && (
            <section className="space-y-2">
              <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                <Link2 className="h-4 w-4 text-accent" /> Liens ({data!.links.length})
              </h2>
              <div className="space-y-2">
                {data!.links.map((l) => {
                  const safeHref = toSafeExternalUrl(l.url);
                  if (!safeHref) return null;
                  return (
                    <a
                      key={l.id}
                      href={safeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3.5 hover:border-blue-400 dark:border-slate-800 dark:bg-[#0D1526]"
                    >
                      <div>
                        <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">{l.title}</p>
                        <p className="text-xs text-slate-500">
                          {l.subject_name} · {l.domain}
                        </p>
                      </div>
                      <ExternalLink className="h-4 w-4 text-slate-400" />
                    </a>
                  );
                })}
              </div>
            </section>
          )}

          {(data!.semesters.length > 0 || data!.units.length > 0) && (
            <section className="space-y-2">
              <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-slate-900 dark:text-white">
                <FolderKanban className="h-4 w-4 text-accent" /> Semestres & UE
              </h2>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {data!.semesters.map((sem) => (
                  <Link
                    key={`sem-${sem.id}`}
                    to="/app/academics"
                    className="rounded-xl border border-slate-200 bg-white p-3.5 hover:border-blue-400 dark:border-slate-800 dark:bg-[#0D1526]"
                  >
                    <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">{sem.name}</p>
                    <p className="text-xs text-slate-500">{sem.description || 'Semestre'}</p>
                  </Link>
                ))}
                {data!.units.map((u) => (
                  <Link
                    key={`ue-${u.id}`}
                    to="/app/academics"
                    className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3.5 hover:border-blue-400 dark:border-slate-800 dark:bg-[#0D1526]"
                  >
                    <Layers className="h-4 w-4 text-accent" />
                    <div>
                      <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                        {u.code} — {u.title}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

// ======================= NOTIFICATIONS PAGE =======================
export function NotificationsPage() {
  const qc = useQueryClient();
  const { user, updateUserLocal } = useAuth();
  const [pushState, setPushState] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );

  const { data, isLoading } = useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      apiRequest<{ items: NotificationItem[]; unreadCount: number }>('/api/notifications', {
        cacheKey: 'notifications',
      }),
  });

  const markRead = async (id: number) => {
    await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
    qc.invalidateQueries({ queryKey: ['notifications'] });
  };

  const markAllRead = async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    qc.invalidateQueries({ queryKey: ['notifications'] });
    toast.success('Toutes les notifications sont marquées comme lues.');
  };

  const togglePref = async (key: string) => {
    if (!user) return;
    const nextPrefs = { ...user.notificationPrefs, [key]: !user.notificationPrefs[key] };
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ notification_prefs: nextPrefs }),
      });
      updateUserLocal(res.user);
      toast.success('Préférence enregistrée.');
    } catch {
      toast.error('Impossible de mettre à jour vos préférences.');
    }
  };

  const requestPushPermission = async () => {
    if (typeof Notification === 'undefined') {
      toast.error('Les notifications navigateur ne sont pas prises en charge sur cet appareil.');
      return;
    }
    const perm = await Notification.requestPermission();
    setPushState(perm);
    if (perm === 'granted') {
      await apiRequest('/api/notifications/push-subscription', {
        method: 'POST',
        body: JSON.stringify({
          endpoint: `${window.location.origin}/push/user-${user?.id}`,
          enabled: true,
        }),
      });
      new Notification('SORA — Notifications activées', {
        body: 'Vous recevrez les alertes académiques et informations importantes.',
        icon: '/pwa-192x192.png',
      });
      toast.success('Notifications push PWA activées.');
    } else {
      toast.info('Autorisation de notification non accordée.');
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="min-w-0 space-y-4 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C] dark:text-white">
              Centre de notifications
            </h1>
            <p className="mt-0.5 text-sm text-slate-500">
              {data?.unreadCount || 0} non lue{(data?.unreadCount || 0) > 1 ? 's' : ''}
            </p>
          </div>
          {(data?.unreadCount ?? 0) > 0 && (
            <Button variant="outline" size="sm" onClick={markAllRead}>
              <CheckCheck className="h-4 w-4" />
              Tout marquer comme lu
            </Button>
          )}
        </div>

        {isLoading ? (
          <SkeletonRows count={4} />
        ) : (data?.items.length ?? 0) === 0 ? (
          <EmptyState title="Aucune notification" description="Tes alertes académiques et confirmations apparaîtront ici." />
        ) : (
          <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#0D1526]">
            {data!.items.map((item) => (
              <div
                key={item.id}
                className={`flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-start sm:gap-4 ${
                  item.is_read === 0 ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <p className="break-words font-display text-sm font-semibold text-slate-900 dark:text-white">{item.title}</p>
                  <p className="break-words text-xs leading-relaxed text-slate-600 dark:text-slate-300">{item.message}</p>
                  <p className="font-mono text-[11px] tabular-nums text-slate-400">{formatDateTime(item.created_at)}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {item.link_url && (
                    <Link to={item.link_url} className="inline-flex min-h-[32px] items-center text-xs font-medium text-accent hover:underline">
                      Ouvrir
                    </Link>
                  )}
                  {item.is_read === 0 && (
                    <Button variant="ghost" size="sm" onClick={() => markRead(item.id)}>
                      Lu
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Preferences & Push Consent */}
      <aside className="min-w-0 space-y-5 lg:col-span-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1526]">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-accent" />
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">Notifications push PWA</h2>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Autorise les notifications système sur cet appareil pour ne manquer aucune annonce importante.
          </p>
          <div className="mt-4">
            {pushState === 'granted' ? (
              <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                Autorisées sur ce navigateur
              </p>
            ) : (
              <Button variant="primary" size="sm" onClick={requestPushPermission} className="w-full">
                Activer les notifications push
              </Button>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1526]">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">Préférences par type</h2>
          <div className="mt-3 space-y-3">
            {[
              { key: 'semesters', label: 'Création de semestres' },
              { key: 'subjects', label: 'Ajout de matières' },
              { key: 'notes', label: 'Enregistrement de notes' },
              { key: 'documents', label: 'Ajout de documents' },
              { key: 'admin', label: 'Alertes administratives' },
            ].map((pref) => (
              <label key={pref.key} className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <span>{pref.label}</span>
                <input
                  type="checkbox"
                  checked={user?.notificationPrefs?.[pref.key] !== false}
                  onChange={() => togglePref(pref.key)}
                  className="h-4 w-4 rounded border-slate-300"
                />
              </label>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}

// ======================= STUDENT SETTINGS PAGE =======================
export function StudentSettingsPage() {
  const { user, profile, themeMode, themeAccent, applyTheme, updateUserLocal, triggerSyncNow, pendingSyncCount, logout } =
    useAuth();
  const [saving, setSaving] = useState(false);
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdForm, setPwdForm] = useState({ current_password: '', new_password: '', confirm_password: '' });

  const [form, setForm] = useState({
    first_name: user?.firstName || '',
    last_name: user?.lastName || '',
    institution_name: profile?.institution_name || '',
    country: profile?.country || '',
    study_level: profile?.study_level || '',
    field_of_study: profile?.field_of_study || '',
    specialty: profile?.specialty || '',
    current_academic_year: profile?.current_academic_year || '',
    bio: profile?.bio || '',
  });

  const { data: meData, refetch: refetchSessions } = useQuery({
    queryKey: ['auth-me'],
    queryFn: () =>
      apiRequest<{
        sessions: Array<{ id: number; user_agent: string; ip_address: string; created_at: string; expires_at: string }>;
      }>('/api/auth/me'),
  });

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiRequest<{ user: AuthUser; profile: AcademicProfile }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(form),
      });
      updateUserLocal(res.user, res.profile);
      toast.success('Profil académique mis à jour.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Erreur.');
    } finally {
      setSaving(false);
    }
  };

  const handleThemeSave = async (mode: 'light' | 'dark' | 'system', accent: string) => {
    applyTheme(mode, accent);
    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ theme_mode: mode, theme_accent: accent }),
      });
      updateUserLocal(res.user);
    } catch {
      // Theme still applied locally
    }
  };

  const revokeSession = async (id: number) => {
    await apiRequest(`/api/auth/sessions/${id}`, { method: 'DELETE' });
    refetchSessions();
    toast.success('Session révoquée.');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwdForm.new_password.length < 8) {
      toast.error('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (pwdForm.new_password !== pwdForm.confirm_password) {
      toast.error('Les nouveaux mots de passe ne correspondent pas.');
      return;
    }
    setPwdSaving(true);
    try {
      await apiRequest('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          current_password: pwdForm.current_password,
          new_password: pwdForm.new_password,
        }),
      });
      setPwdForm({ current_password: '', new_password: '', confirm_password: '' });
      refetchSessions();
      toast.success('Mot de passe mis à jour. Vos autres sessions ont été déconnectées.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Impossible de modifier le mot de passe.');
    } finally {
      setPwdSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C] dark:text-white">
          Paramètres & Apparence
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Gère ton profil universitaire, la personnalisation du thème, tes sessions et l’installation PWA.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Academic Profile Form */}
        <form
          onSubmit={handleSaveProfile}
          className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#0D1526] lg:col-span-7"
        >
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Profil académique</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel>Prénom</FieldLabel>
              <Input value={form.first_name} onChange={(e) => setForm({ ...form, first_name: e.target.value })} />
            </div>
            <div>
              <FieldLabel>Nom</FieldLabel>
              <Input value={form.last_name} onChange={(e) => setForm({ ...form, last_name: e.target.value })} />
            </div>
            <div>
              <FieldLabel>Établissement</FieldLabel>
              <Input value={form.institution_name} onChange={(e) => setForm({ ...form, institution_name: e.target.value })} />
            </div>
            <div>
              <FieldLabel>Pays</FieldLabel>
              <Input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} />
            </div>
            <div>
              <FieldLabel>Niveau d’études</FieldLabel>
              <Input value={form.study_level} onChange={(e) => setForm({ ...form, study_level: e.target.value })} />
            </div>
            <div>
              <FieldLabel>Année académique</FieldLabel>
              <Input value={form.current_academic_year} onChange={(e) => setForm({ ...form, current_academic_year: e.target.value })} />
            </div>
            <div>
              <FieldLabel>Filière</FieldLabel>
              <Input value={form.field_of_study} onChange={(e) => setForm({ ...form, field_of_study: e.target.value })} />
            </div>
            <div>
              <FieldLabel optional>Spécialité</FieldLabel>
              <Input value={form.specialty} onChange={(e) => setForm({ ...form, specialty: e.target.value })} />
            </div>
          </div>
          <div>
            <FieldLabel optional>Bio académique</FieldLabel>
            <Textarea rows={2} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
          </div>
          <div className="flex justify-end pt-2">
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Enregistrement...' : 'Enregistrer le profil'}
            </Button>
          </div>
        </form>

        {/* Right Column: Theme + PWA + Sessions */}
        <div className="min-w-0 space-y-5 lg:col-span-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#0D1526]">
            <div className="flex items-center gap-2">
              <Palette className="h-4 w-4 text-accent" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Apparence & Thème
              </h2>
            </div>

            <div className="mt-4">
              <FieldLabel>Mode d’affichage</FieldLabel>
              <Select
                value={themeMode}
                onChange={(e) => handleThemeSave(e.target.value as 'light' | 'dark' | 'system', themeAccent)}
              >
                <option value="light">Mode clair</option>
                <option value="dark">Mode sombre</option>
                <option value="system">Automatique (système)</option>
              </Select>
            </div>

            <div className="mt-4">
              <FieldLabel>Couleur d’accent</FieldLabel>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'electric-blue', label: 'Bleu électrique', hex: '#2563EB' },
                  { id: 'academic-violet', label: 'Violet', hex: '#7C3AED' },
                  { id: 'midnight-navy', label: 'Bleu nuit', hex: '#0F274F' },
                  { id: 'emerald', label: 'Émeraude', hex: '#059669' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleThemeSave(themeMode, opt.id)}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                      themeAccent === opt.id
                        ? 'border-blue-600 bg-accent-soft text-accent'
                        : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <span className="h-3.5 w-3.5 rounded-full" style={{ backgroundColor: opt.hex }} />
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#0D1526]">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Application PWA & Hors ligne
            </h2>
            <p className="mt-1.5 text-xs text-slate-500">
              Modifications hors ligne en attente : <strong className="font-mono">{pendingSyncCount}</strong>
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <PWAInstallButton variant="primary" size="sm" />
              <Button variant="outline" size="sm" onClick={() => void triggerSyncNow()}>
                <RefreshCw className="h-3.5 w-3.5" />
                Synchroniser maintenant
              </Button>
            </div>
          </div>

          <form
            onSubmit={handleChangePassword}
            className="space-y-3.5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#0D1526]"
          >
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-accent" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Mot de passe & Sécurité
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Le changement de mot de passe déconnecte automatiquement toutes vos autres sessions actives.
            </p>
            <div>
              <FieldLabel>Mot de passe actuel</FieldLabel>
              <Input
                type="password"
                required
                value={pwdForm.current_password}
                onChange={(e) => setPwdForm({ ...pwdForm, current_password: e.target.value })}
              />
            </div>
            <div>
              <FieldLabel>Nouveau mot de passe (8 caractères min.)</FieldLabel>
              <Input
                type="password"
                required
                minLength={8}
                value={pwdForm.new_password}
                onChange={(e) => setPwdForm({ ...pwdForm, new_password: e.target.value })}
              />
            </div>
            <div>
              <FieldLabel>Confirmer le nouveau mot de passe</FieldLabel>
              <Input
                type="password"
                required
                minLength={8}
                value={pwdForm.confirm_password}
                onChange={(e) => setPwdForm({ ...pwdForm, confirm_password: e.target.value })}
              />
            </div>
            <div className="flex justify-end pt-1">
              <Button type="submit" variant="primary" size="sm" disabled={pwdSaving}>
                {pwdSaving ? 'Mise à jour...' : 'Changer le mot de passe'}
              </Button>
            </div>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#0D1526]">
            <div className="flex items-center gap-2">
              <Laptop className="h-4 w-4 text-accent" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">Sessions actives</h2>
            </div>
            <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {(meData?.sessions || []).slice(0, 5).map((s) => (
                <li key={s.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-slate-800 dark:text-slate-200">
                      {s.user_agent?.slice(0, 48) || 'Navigateur'}
                    </p>
                    <p className="font-mono text-[11px] text-slate-400">{formatDateTime(s.created_at)}</p>
                  </div>
                  <button
                    type="button"
                    aria-label="Révoquer la session"
                    onClick={() => revokeSession(s.id)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>

            <div className="mt-4 border-t border-slate-100 pt-4 dark:border-slate-800 lg:hidden">
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={async () => {
                  await logout();
                  toast.success('Vous êtes déconnecté.');
                }}
                className="w-full text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <LogOut className="h-4 w-4" />
                Se déconnecter
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
