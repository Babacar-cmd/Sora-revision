import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Check,
  CheckSquare,
  Code2,
  ExternalLink,
  Heading1,
  Heading2,
  Image as ImageIcon,
  Link2,
  List,
  ListOrdered,
  Pin,
  Plus,
  Quote,
  Search,
  Table2,
  Trash2,
  Type,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError } from '../../../models/apiClient';
import { enqueueNoteMutation } from '../../../models/offlineSyncModel';
import { useOnlineStatus } from '../../../controllers/usePWAController';
import { formatDateTime, toSafeExternalUrl } from '../../../lib/utils';
import type { NoteBlock, NoteBlockType, NoteItem } from '../../../models/sora';
import { Button, ConfirmDialog, EmptyState, Input, Select } from '../ui/primitives';

const CATEGORIES = ['Cours', 'Fiche de révision', 'TD / TP', 'Examen', 'Résumé', 'Projet'];

function createBlock(type: NoteBlockType): NoteBlock {
  const id = `blk_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  if (type === 'table') {
    return {
      id,
      type,
      content: '',
      rows: [
        ['Concept', 'Définition', 'Exemple'],
        ['', '', ''],
      ],
    };
  }
  if (type === 'code') {
    return { id, type, content: '', language: 'typescript' };
  }
  if (type === 'todo') {
    return { id, type, content: '', checked: false };
  }
  if (type === 'image' || type === 'link') {
    return { id, type, content: '', url: '', caption: '' };
  }
  return { id, type, content: '' };
}

function parseBlocks(raw: string): NoteBlock[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed as NoteBlock[];
  } catch {
    // ignore
  }
  return [createBlock('paragraph')];
}

export function NotesWorkspace({ subjectId }: { subjectId: number }) {
  const qc = useQueryClient();
  const isOnline = useOnlineStatus();
  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Toutes');
  const [activeNoteId, setActiveNoteId] = useState<number | null>(null);

  // Editor state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Cours');
  const [blocks, setBlocks] = useState<NoteBlock[]>([]);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'offline-queued'>('idle');
  const [deleteTarget, setDeleteTarget] = useState<NoteItem | null>(null);
  const loadedVersionRef = useRef<number>(1);
  const skipNextAutosave = useRef<boolean>(true);

  const { data: notes = [], isLoading } = useQuery({
    queryKey: ['subject-notes', subjectId, showArchived],
    queryFn: () =>
      apiRequest<NoteItem[]>(`/api/subjects/${subjectId}/notes?archived=${showArchived}`, {
        cacheKey: `notes-${subjectId}-${showArchived}`,
      }),
  });

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes.filter((n) => {
      if (categoryFilter !== 'Toutes' && n.category !== categoryFilter) return false;
      if (!q) return true;
      return n.title.toLowerCase().includes(q) || n.plain_text.toLowerCase().includes(q);
    });
  }, [notes, search, categoryFilter]);

  const activeNote = notes.find((n) => n.id === activeNoteId) || null;

  useEffect(() => {
    if (!activeNoteId && notes.length > 0) {
      selectNote(notes[0]);
    } else if (activeNoteId && !notes.some((n) => n.id === activeNoteId)) {
      if (notes.length > 0) selectNote(notes[0]);
      else setActiveNoteId(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes.length, showArchived]);

  const selectNote = (note: NoteItem) => {
    skipNextAutosave.current = true;
    setActiveNoteId(note.id);
    setTitle(note.title);
    setCategory(note.category || 'Cours');
    setBlocks(parseBlocks(note.content_json));
    loadedVersionRef.current = note.version || 1;
    setSaveState('saved');
  };

  // Debounced autosave
  useEffect(() => {
    if (!activeNoteId) return;
    if (skipNextAutosave.current) {
      skipNextAutosave.current = false;
      return;
    }

    setSaveState('saving');
    const timer = window.setTimeout(async () => {
      if (!isOnline) {
        enqueueNoteMutation({
          noteId: activeNoteId,
          subjectId,
          title: title.trim() || 'Sans titre',
          category,
          blocks,
          expectedVersion: loadedVersionRef.current,
          queuedAt: new Date().toISOString(),
        });
        setSaveState('offline-queued');
        return;
      }

      try {
        const updated = await apiRequest<NoteItem>(`/api/notes/${activeNoteId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: title.trim() || 'Sans titre',
            category,
            blocks,
          }),
        });
        loadedVersionRef.current = updated.version;
        setSaveState('saved');
        qc.invalidateQueries({ queryKey: ['subject-notes', subjectId] });
      } catch {
        enqueueNoteMutation({
          noteId: activeNoteId,
          subjectId,
          title: title.trim() || 'Sans titre',
          category,
          blocks,
          expectedVersion: loadedVersionRef.current,
          queuedAt: new Date().toISOString(),
        });
        setSaveState('offline-queued');
      }
    }, 850);

    return () => window.clearTimeout(timer);
  }, [title, category, blocks, activeNoteId, isOnline, qc, subjectId]);

  const createNewNote = async () => {
    try {
      const created = await apiRequest<NoteItem>(`/api/subjects/${subjectId}/notes`, {
        method: 'POST',
        body: JSON.stringify({
          title: 'Nouvelle note de cours',
          category: 'Cours',
          blocks: [createBlock('paragraph')],
        }),
      });
      await qc.invalidateQueries({ queryKey: ['subject-notes', subjectId] });
      qc.invalidateQueries({ queryKey: ['subject-detail', subjectId] });
      selectNote(created);
      toast.success('Note créée.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Impossible de créer la note.');
    }
  };

  const togglePin = async (note: NoteItem) => {
    try {
      await apiRequest(`/api/notes/${note.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_pinned: note.is_pinned !== 1 }),
      });
      qc.invalidateQueries({ queryKey: ['subject-notes', subjectId] });
      qc.invalidateQueries({ queryKey: ['favorites'] });
    } catch {
      toast.error('Impossible de modifier l’épinglage.');
    }
  };

  const toggleArchive = async (note: NoteItem) => {
    try {
      await apiRequest(`/api/notes/${note.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_archived: note.is_archived !== 1 }),
      });
      toast.success(note.is_archived === 1 ? 'Note restaurée.' : 'Note archivée.');
      qc.invalidateQueries({ queryKey: ['subject-notes', subjectId] });
    } catch {
      toast.error('Erreur lors de l’archivage.');
    }
  };

  const confirmDeleteNote = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/notes/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Note supprimée.');
      if (activeNoteId === deleteTarget.id) setActiveNoteId(null);
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ['subject-notes', subjectId] });
      qc.invalidateQueries({ queryKey: ['subject-detail', subjectId] });
    } catch {
      toast.error('Suppression impossible.');
    }
  };

  const updateBlock = (id: string, patch: Partial<NoteBlock>) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const addBlock = (type: NoteBlockType) => {
    setBlocks((prev) => [...prev, createBlock(type)]);
  };

  const removeBlock = (id: string) => {
    setBlocks((prev) => (prev.length > 1 ? prev.filter((b) => b.id !== id) : prev));
  };

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Left Column: Notes List */}
      <div className="min-w-0 space-y-3 lg:col-span-4">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une note..."
              className="pl-9"
            />
          </div>
          <Button variant="primary" size="md" onClick={createNewNote} className="shrink-0">
            <Plus className="h-4 w-4" />
            <span className="hidden xs:inline sm:inline">Nouvelle</span>
          </Button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <Select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="h-9 text-xs">
            <option value="Toutes">Toutes les catégories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
          <Button variant="outline" size="sm" onClick={() => setShowArchived((v) => !v)} className="shrink-0">
            <Archive className="h-3.5 w-3.5" />
            {showArchived ? 'Actives' : 'Archives'}
          </Button>
        </div>

        <div className="max-h-[260px] space-y-2 overflow-y-auto pr-0.5 lg:max-h-[600px]">
          {isLoading ? (
            <div className="h-32 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/50" />
          ) : filteredNotes.length === 0 ? (
            <EmptyState
              title="Aucune note"
              description="Crée ta première fiche de cours dans cette matière."
              action={
                <Button variant="primary" size="sm" onClick={createNewNote}>
                  Créer une note
                </Button>
              }
            />
          ) : (
            filteredNotes.map((note) => {
              const selected = note.id === activeNoteId;
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => selectNote(note)}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-blue-500 bg-accent-soft/60 dark:border-blue-500'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#0D1526]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">
                      {note.title}
                    </p>
                    {note.is_pinned === 1 && <Pin className="h-3.5 w-3.5 shrink-0 text-accent" />}
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                    {note.plain_text || 'Note vide...'}
                  </p>
                  <p className="mt-2 font-mono text-[11px] tabular-nums text-slate-400">
                    {note.category} · {formatDateTime(note.updated_at)}
                  </p>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Right Column: Rich Block Note Editor */}
      <div className="min-w-0 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1526] lg:col-span-8">
        {!activeNote ? (
          <div className="flex min-h-[320px] items-center justify-center p-6 text-center sm:min-h-[420px] sm:p-8">
            <div>
              <p className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Sélectionne ou crée une note
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Rédige avec titres, listes, tableaux, blocs de code, images et sauvegarde automatique.
              </p>
              <Button variant="primary" size="md" className="mt-4" onClick={createNewNote}>
                <Plus className="h-4 w-4" />
                Prendre une note
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col">
            {/* Top Editor Meta & Autosave Status */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 px-4 py-3 dark:border-slate-800 sm:gap-3 sm:px-5 sm:py-3.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <Select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="h-9 w-36 text-xs sm:h-8 sm:w-40"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
                <span className="text-xs text-slate-400">
                  {saveState === 'saving' && 'Enregistrement...'}
                  {saveState === 'saved' && (
                    <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                      <Check className="h-3.5 w-3.5" /> Enregistré
                    </span>
                  )}
                  {saveState === 'offline-queued' && (
                    <span className="text-amber-600 dark:text-amber-400">En attente de synchro hors ligne</span>
                  )}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <Button variant="ghost" size="sm" onClick={() => togglePin(activeNote)}>
                  <Pin className={`h-3.5 w-3.5 ${activeNote.is_pinned === 1 ? 'text-accent' : ''}`} />
                  <span className="hidden sm:inline">{activeNote.is_pinned === 1 ? 'Épinglée' : 'Épingler'}</span>
                </Button>
                <Button variant="ghost" size="sm" onClick={() => toggleArchive(activeNote)}>
                  <Archive className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{activeNote.is_archived === 1 ? 'Restaurer' : 'Archiver'}</span>
                </Button>
                <Button variant="ghost" size="icon" aria-label="Supprimer la note" onClick={() => setDeleteTarget(activeNote)}>
                  <Trash2 className="h-4 w-4 text-red-500" />
                </Button>
              </div>
            </div>

            {/* Formatting Block Toolbar */}
            <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-100 bg-slate-50/70 px-3 py-2 no-scrollbar dark:border-slate-800 dark:bg-slate-900/40 sm:flex-wrap sm:px-4">
              {[
                { type: 'h1' as NoteBlockType, label: 'Titre 1', icon: Heading1 },
                { type: 'h2' as NoteBlockType, label: 'Titre 2', icon: Heading2 },
                { type: 'paragraph' as NoteBlockType, label: 'Texte', icon: Type },
                { type: 'bullet' as NoteBlockType, label: 'Puces', icon: List },
                { type: 'numbered' as NoteBlockType, label: 'Liste', icon: ListOrdered },
                { type: 'todo' as NoteBlockType, label: 'Tâche', icon: CheckSquare },
                { type: 'quote' as NoteBlockType, label: 'Citation', icon: Quote },
                { type: 'code' as NoteBlockType, label: 'Code', icon: Code2 },
                { type: 'table' as NoteBlockType, label: 'Tableau', icon: Table2 },
                { type: 'image' as NoteBlockType, label: 'Image', icon: ImageIcon },
                { type: 'link' as NoteBlockType, label: 'Lien', icon: Link2 },
              ].map((tool) => {
                const Icon = tool.icon;
                return (
                  <button
                    key={tool.type}
                    type="button"
                    onClick={() => addBlock(tool.type)}
                    title={tool.label}
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{tool.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Editable Canvas */}
            <div className="space-y-4 p-4 sm:p-6">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Titre de la note..."
                className="w-full border-0 bg-transparent font-display text-xl font-bold text-[#0B162C] placeholder:text-slate-300 focus:outline-none dark:text-white dark:placeholder:text-slate-600 sm:text-2xl"
              />

              <div className="space-y-3">
                {blocks.map((block, index) => (
                  <div key={block.id} className="group relative flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      {block.type === 'h1' && (
                        <input
                          value={block.content}
                          onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                          placeholder="Grand titre..."
                          className="w-full bg-transparent font-display text-xl font-bold text-slate-900 focus:outline-none dark:text-white"
                        />
                      )}
                      {block.type === 'h2' && (
                        <input
                          value={block.content}
                          onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                          placeholder="Sous-titre..."
                          className="w-full bg-transparent font-display text-lg font-semibold text-slate-900 focus:outline-none dark:text-white"
                        />
                      )}
                      {block.type === 'h3' && (
                        <input
                          value={block.content}
                          onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                          placeholder="Section..."
                          className="w-full bg-transparent font-display text-base font-semibold text-slate-800 focus:outline-none dark:text-slate-100"
                        />
                      )}
                      {block.type === 'paragraph' && (
                        <textarea
                          rows={2}
                          value={block.content}
                          onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                          placeholder="Rédige ton cours ici..."
                          className="w-full resize-y bg-transparent text-sm leading-relaxed text-slate-700 focus:outline-none dark:text-slate-200"
                        />
                      )}
                      {block.type === 'bullet' && (
                        <div className="flex items-start gap-2.5">
                          <span className="mt-1.5 text-slate-400">•</span>
                          <input
                            value={block.content}
                            onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                            placeholder="Élément de liste..."
                            className="w-full bg-transparent text-sm text-slate-700 focus:outline-none dark:text-slate-200"
                          />
                        </div>
                      )}
                      {block.type === 'numbered' && (
                        <div className="flex items-start gap-2.5">
                          <span className="mt-0.5 font-mono text-xs text-slate-400">{index + 1}.</span>
                          <input
                            value={block.content}
                            onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                            placeholder="Étape numérotée..."
                            className="w-full bg-transparent text-sm text-slate-700 focus:outline-none dark:text-slate-200"
                          />
                        </div>
                      )}
                      {block.type === 'todo' && (
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={Boolean(block.checked)}
                            onChange={(e) => updateBlock(block.id, { checked: e.target.checked })}
                            className="h-4 w-4 rounded border-slate-300"
                          />
                          <input
                            value={block.content}
                            onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                            placeholder="Point à réviser..."
                            className={`w-full bg-transparent text-sm focus:outline-none ${
                              block.checked ? 'line-through text-slate-400' : 'text-slate-700 dark:text-slate-200'
                            }`}
                          />
                        </div>
                      )}
                      {block.type === 'quote' && (
                        <div className="rounded-lg bg-slate-50 px-4 py-3 dark:bg-slate-900/60">
                          <textarea
                            rows={2}
                            value={block.content}
                            onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                            placeholder="Citation ou théorème important..."
                            className="w-full resize-none bg-transparent text-sm italic text-slate-700 focus:outline-none dark:text-slate-300"
                          />
                        </div>
                      )}
                      {block.type === 'code' && (
                        <div className="overflow-hidden rounded-xl border border-slate-200 bg-[#0B162C] text-slate-100 dark:border-slate-700">
                          <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5">
                            <input
                              value={block.language || 'code'}
                              onChange={(e) => updateBlock(block.id, { language: e.target.value })}
                              className="w-28 bg-transparent font-mono text-[11px] text-blue-300 focus:outline-none"
                              placeholder="langage"
                            />
                          </div>
                          <textarea
                            rows={4}
                            value={block.content}
                            onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                            placeholder="// Code ou formule..."
                            className="w-full resize-y bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-100 focus:outline-none"
                          />
                        </div>
                      )}
                      {block.type === 'table' && block.rows && (
                        <div className="space-y-2 overflow-x-auto rounded-xl border border-slate-200 p-3 dark:border-slate-800">
                          <table className="w-full border-collapse text-xs">
                            <tbody>
                              {block.rows.map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {row.map((cell, cIdx) => (
                                    <td key={cIdx} className="border border-slate-200 p-1 dark:border-slate-700">
                                      <input
                                        value={cell}
                                        onChange={(e) => {
                                          const nextRows = block.rows!.map((r, ri) =>
                                            ri === rIdx ? r.map((c, ci) => (ci === cIdx ? e.target.value : c)) : r
                                          );
                                          updateBlock(block.id, { rows: nextRows });
                                        }}
                                        className={`min-w-[90px] w-full bg-transparent px-2 py-1 focus:outline-none ${
                                          rIdx === 0 ? 'font-semibold text-slate-900 dark:text-white' : 'text-slate-700 dark:text-slate-300'
                                        }`}
                                      />
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                updateBlock(block.id, {
                                  rows: [...block.rows!, new Array(block.rows![0]?.length || 3).fill('')],
                                })
                              }
                            >
                              + Ligne
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                updateBlock(block.id, {
                                  rows: block.rows!.map((r) => [...r, '']),
                                })
                              }
                            >
                              + Colonne
                            </Button>
                          </div>
                        </div>
                      )}
                      {block.type === 'image' && (
                        <div className="space-y-2 rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                          <Input
                            value={block.url || ''}
                            onChange={(e) => updateBlock(block.id, { url: e.target.value })}
                            placeholder="URL de l’image (https://...)"
                          />
                          <Input
                            value={block.caption || ''}
                            onChange={(e) => updateBlock(block.id, { caption: e.target.value })}
                            placeholder="Légende de l’illustration..."
                          />
                          {toSafeExternalUrl(block.url) && (
                            <img
                              src={toSafeExternalUrl(block.url)!}
                              alt={block.caption || 'Illustration de note'}
                              referrerPolicy="no-referrer"
                              className="max-h-64 rounded-lg object-contain"
                            />
                          )}
                        </div>
                      )}
                      {block.type === 'link' && (
                        <div className="flex flex-col gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800 sm:flex-row sm:flex-wrap sm:items-center">
                          <Input
                            value={block.content}
                            onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                            placeholder="Libellé du lien"
                            className="w-full sm:min-w-[160px] sm:flex-1"
                          />
                          <Input
                            value={block.url || ''}
                            onChange={(e) => updateBlock(block.id, { url: e.target.value })}
                            placeholder="https://..."
                            className="w-full sm:min-w-[180px] sm:flex-1"
                          />
                          {toSafeExternalUrl(block.url) && (
                            <a
                              href={toSafeExternalUrl(block.url)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex h-10 items-center justify-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium text-accent hover:bg-slate-50 dark:border-slate-700"
                            >
                              Ouvrir <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => removeBlock(block.id)}
                      aria-label="Supprimer le bloc"
                      className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-400 opacity-70 transition-opacity hover:bg-red-50 hover:text-red-500 lg:opacity-0 lg:group-hover:opacity-100 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDeleteNote}
        title="Supprimer cette note ?"
        message={`La note « ${deleteTarget?.title || ''} » sera définitivement supprimée.`}
      />
    </div>
  );
}
