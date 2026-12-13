import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Edit3,
  ExternalLink,
  Globe,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  Video,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError, requestScopedMediaUrl } from '../../../models/apiClient';
import { formatShortDate, getEmbedUrl, toSafeExternalUrl } from '../../../lib/utils';
import type { SavedLinkItem, VideoItem } from '../../../models/sora';
import { Button, ConfirmDialog, EmptyState, FieldLabel, Input, Modal, Select, Textarea } from '../ui/primitives';

export function VideosWorkspace({ subjectId }: { subjectId: number }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [sourceMode, setSourceMode] = useState<'url' | 'upload'>('url');
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Cours magistral');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [playingVideo, setPlayingVideo] = useState<VideoItem | null>(null);
  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VideoItem | null>(null);

  useEffect(() => {
    let active = true;
    if (!playingVideo || playingVideo.source_type !== 'upload') {
      setStreamUrl(null);
      return;
    }
    setStreamUrl(null);
    requestScopedMediaUrl('video', playingVideo.id)
      .then((nextUrl) => {
        if (active) setStreamUrl(nextUrl);
      })
      .catch((err) => {
        if (active) {
          toast.error(err instanceof ApiError ? err.message : 'Lecture vidéo indisponible.');
          setPlayingVideo(null);
        }
      });
    return () => {
      active = false;
    };
  }, [playingVideo]);

  const { data: videos = [], isLoading } = useQuery({
    queryKey: ['subject-videos', subjectId],
    queryFn: () =>
      apiRequest<VideoItem[]>(`/api/subjects/${subjectId}/videos`, { cacheKey: `videos-${subjectId}` }),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return videos.filter((v) => !q || v.title.toLowerCase().includes(q) || v.category.toLowerCase().includes(q));
  }, [videos, search]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['subject-videos', subjectId] });
    qc.invalidateQueries({ queryKey: ['subject-detail', subjectId] });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (sourceMode === 'upload') {
        if (!videoFile) {
          toast.error('Veuillez sélectionner un fichier vidéo.');
          setSubmitting(false);
          return;
        }
        const form = new FormData();
        form.append('file', videoFile);
        form.append('title', title);
        form.append('description', description);
        form.append('category', category);
        await apiRequest(`/api/subjects/${subjectId}/videos`, { method: 'POST', body: form });
      } else {
        await apiRequest(`/api/subjects/${subjectId}/videos`, {
          method: 'POST',
          body: JSON.stringify({ title, url, description, category }),
        });
      }
      toast.success('Vidéo enregistrée.');
      setModalOpen(false);
      setTitle('');
      setUrl('');
      setDescription('');
      setVideoFile(null);
      invalidate();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Erreur lors de l’ajout.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/videos/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Vidéo supprimée.');
      setDeleteTarget(null);
      invalidate();
    } catch {
      toast.error('Suppression impossible.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="relative w-full sm:min-w-[200px] sm:max-w-md sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher une vidéo..." className="pl-9" />
        </div>
        <Button variant="primary" size="sm" onClick={() => setModalOpen(true)} className="w-full sm:w-auto">
          <Plus className="h-4 w-4" />
          Enregistrer une vidéo
        </Button>
      </div>

      {isLoading ? (
        <div className="h-40 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/50" />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Aucune ressource vidéo"
          description="Ajoute des cours YouTube, Vimeo ou téléverse tes propres capsules vidéo de révision."
          action={
            <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
              Ajouter une vidéo
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((vid) => (
            <div
              key={vid.id}
              className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1526]"
            >
              <button
                type="button"
                onClick={() => setPlayingVideo(vid)}
                className="group relative flex aspect-video w-full items-center justify-center overflow-hidden bg-[#0B162C] cursor-pointer"
              >
                {vid.thumbnail_url ? (
                  <img
                    src={vid.thumbnail_url}
                    alt={vid.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover opacity-85 transition-transform duration-200 group-hover:scale-105"
                  />
                ) : (
                  <Video className="h-10 w-10 text-slate-500" />
                )}
                <span className="absolute flex h-12 w-12 items-center justify-center rounded-full bg-white/95 text-[#0B162C] shadow-md transition-transform group-hover:scale-105">
                  <Play className="ml-0.5 h-5 w-5 fill-current" />
                </span>
              </button>

              <div className="p-4">
                <p className="font-mono text-[11px] text-slate-400">
                  {vid.category} · {vid.source_type === 'upload' ? 'Vidéo personnelle' : vid.platform} · {formatShortDate(vid.created_at)}
                </p>
                <h3 className="mt-1 line-clamp-1 font-display text-sm font-semibold text-slate-900 dark:text-white">
                  {vid.title}
                </h3>
                {vid.description && (
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{vid.description}</p>
                )}
                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 dark:border-slate-800">
                  <Button variant="ghost" size="sm" onClick={() => setPlayingVideo(vid)}>
                    <Play className="h-3.5 w-3.5" />
                    Regarder
                  </Button>
                  <button
                    type="button"
                    aria-label="Supprimer la vidéo"
                    onClick={() => setDeleteTarget(vid)}
                    className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Video Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Ajouter une ressource vidéo">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setSourceMode('url')}
              className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                sourceMode === 'url' ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0D1526] dark:text-white' : 'text-slate-500'
              }`}
            >
              URL (YouTube / Vimeo)
            </button>
            <button
              type="button"
              onClick={() => setSourceMode('upload')}
              className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                sourceMode === 'upload' ? 'bg-white text-slate-900 shadow-xs dark:bg-[#0D1526] dark:text-white' : 'text-slate-500'
              }`}
            >
              Fichier personnel
            </button>
          </div>

          <div>
            <FieldLabel>Titre de la vidéo</FieldLabel>
            <Input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Cours sur les graphes orientés" />
          </div>

          {sourceMode === 'url' ? (
            <div>
              <FieldLabel>Lien de la vidéo</FieldLabel>
              <Input required type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=..." />
            </div>
          ) : (
            <div>
              <FieldLabel>Fichier vidéo (MP4, WebM)</FieldLabel>
              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3.5 py-3 text-xs text-slate-600 dark:border-slate-700 dark:text-slate-300">
                <Upload className="h-4 w-4 text-accent" />
                <span>{videoFile ? videoFile.name : 'Sélectionner un fichier vidéo'}</span>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/ogg"
                  className="hidden"
                  onChange={(e) => setVideoFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>
          )}

          <div>
            <FieldLabel>Catégorie</FieldLabel>
            <Select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="Cours magistral">Cours magistral</option>
              <option value="Tutoriel">Tutoriel</option>
              <option value="Conférence">Conférence</option>
              <option value="Méthodologie">Méthodologie</option>
              <option value="Correction TD">Correction TD</option>
            </Select>
          </div>

          <div>
            <FieldLabel optional>Description</FieldLabel>
            <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? 'Enregistrement...' : 'Enregistrer'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Embedded Player Modal */}
      <Modal
        open={Boolean(playingVideo)}
        onClose={() => setPlayingVideo(null)}
        title={playingVideo?.title || 'Lecteur vidéo'}
        description={playingVideo?.description}
        maxWidth="max-w-4xl"
      >
        {playingVideo && (
          <div className="space-y-4">
            {playingVideo.source_type === 'upload' ? (
              streamUrl ? (
                <video controls className="aspect-video w-full rounded-xl bg-black" src={streamUrl} />
              ) : (
                <div className="flex aspect-video w-full items-center justify-center rounded-xl bg-slate-950 text-xs text-slate-400">
                  Préparation du flux vidéo sécurisé...
                </div>
              )
            ) : getEmbedUrl(playingVideo.url, playingVideo.platform) ? (
              <iframe
                title={playingVideo.title}
                src={getEmbedUrl(playingVideo.url, playingVideo.platform)!}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="aspect-video w-full rounded-xl border-0"
              />
            ) : (
              <div className="rounded-xl border border-slate-200 p-6 text-center dark:border-slate-800">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  Cette plateforme ne prend pas en charge la lecture intégrée.
                </p>
                {toSafeExternalUrl(playingVideo.url) ? (
                  <a
                    href={toSafeExternalUrl(playingVideo.url)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-accent hover:underline"
                  >
                    Ouvrir la vidéo dans un nouvel onglet <ExternalLink className="h-4 w-4" />
                  </a>
                ) : (
                  <p className="mt-2 text-xs text-red-500">Lien externe non pris en charge.</p>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Supprimer cette vidéo ?"
        message={`Voulez-vous supprimer « ${deleteTarget?.title || ''} » ?`}
      />
    </div>
  );
}

export function LinksWorkspace({ subjectId }: { subjectId: number }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SavedLinkItem | null>(null);
  const [form, setForm] = useState({ title: '', url: '', description: '', category: 'Référence' });
  const [deleteTarget, setDeleteTarget] = useState<SavedLinkItem | null>(null);

  const { data: links = [], isLoading } = useQuery({
    queryKey: ['subject-links', subjectId],
    queryFn: () =>
      apiRequest<SavedLinkItem[]>(`/api/subjects/${subjectId}/links`, { cacheKey: `links-${subjectId}` }),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return links.filter(
      (l) => !q || l.title.toLowerCase().includes(q) || l.domain.toLowerCase().includes(q) || l.category.toLowerCase().includes(q)
    );
  }, [links, search]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['subject-links', subjectId] });
    qc.invalidateQueries({ queryKey: ['subject-detail', subjectId] });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiRequest(`/api/links/${editing.id}`, { method: 'PATCH', body: JSON.stringify(form) });
        toast.success('Lien modifié.');
      } else {
        await apiRequest(`/api/subjects/${subjectId}/links`, { method: 'POST', body: JSON.stringify(form) });
        toast.success('Lien sauvegardé.');
      }
      setModalOpen(false);
      setEditing(null);
      setForm({ title: '', url: '', description: '', category: 'Référence' });
      invalidate();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Erreur.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/links/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Lien supprimé.');
      setDeleteTarget(null);
      invalidate();
    } catch {
      toast.error('Suppression impossible.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="relative w-full sm:min-w-[200px] sm:max-w-md sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un lien..." className="pl-9" />
        </div>
        <Button
          variant="primary"
          size="sm"
          className="w-full sm:w-auto"
          onClick={() => {
            setEditing(null);
            setForm({ title: '', url: '', description: '', category: 'Référence' });
            setModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Ajouter un lien
        </Button>
      </div>

      {isLoading ? (
        <div className="h-32 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/50" />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Aucun lien enregistré"
          description="Sauvegarde des articles scientifiques, documentations officielles, banques d’exercices ou dépôts GitHub."
          action={
            <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
              Ajouter un premier lien
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          {filtered.map((link) => (
            <div
              key={link.id}
              className="flex min-w-0 flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1526]"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                  <span className="inline-flex min-w-0 items-center gap-1.5 font-mono">
                    <Globe className="h-3.5 w-3.5 shrink-0 text-accent" />
                    <span className="truncate">{link.domain || 'Web'}</span>
                  </span>
                  <span className="shrink-0">
                    {link.category} · {formatShortDate(link.created_at)}
                  </span>
                </div>
                <h3 className="mt-2 break-words font-display text-sm font-semibold text-slate-900 dark:text-white">{link.title}</h3>
                {link.description && (
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{link.description}</p>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                {toSafeExternalUrl(link.url) ? (
                  <a
                    href={toSafeExternalUrl(link.url)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[32px] items-center gap-1.5 text-xs font-semibold text-accent hover:underline"
                  >
                    Ouvrir le lien
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                ) : (
                  <span className="text-xs text-slate-400">Lien invalide</span>
                )}
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Modifier le lien"
                    onClick={() => {
                      setEditing(link);
                      setForm({
                        title: link.title,
                        url: link.url,
                        description: link.description,
                        category: link.category,
                      });
                      setModalOpen(true);
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Supprimer le lien"
                    onClick={() => setDeleteTarget(link)}
                    className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Modifier le lien' : 'Enregistrer un lien utile'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <FieldLabel>Titre</FieldLabel>
            <Input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Documentation officielle..." />
          </div>
          <div>
            <FieldLabel>URL</FieldLabel>
            <Input required type="url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://..." />
          </div>
          <div>
            <FieldLabel>Catégorie</FieldLabel>
            <Select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
              <option value="Référence">Référence</option>
              <option value="Documentation">Documentation</option>
              <option value="Article scientifique">Article scientifique</option>
              <option value="Exercices">Exercices</option>
              <option value="Outil">Outil</option>
            </Select>
          </div>
          <div>
            <FieldLabel optional>Description</FieldLabel>
            <Textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" variant="primary">
              Enregistrer
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Supprimer ce lien ?"
        message={`Voulez-vous supprimer « ${deleteTarget?.title || ''} » ?`}
      />
    </div>
  );
}
