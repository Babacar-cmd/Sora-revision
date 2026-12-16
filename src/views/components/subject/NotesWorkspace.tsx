import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Code2,
  ExternalLink,
  FolderOpen,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Link2,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  NotebookPen,
  Pencil,
  Pin,
  Plus,
  Quote,
  Save,
  Search,
  Table2,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError } from '../../../models/apiClient';
import { enqueueNoteMutation } from '../../../models/offlineSyncModel';
import { useOnlineStatus } from '../../../controllers/usePWAController';
import { formatDateTime, toSafeExternalUrl } from '../../../lib/utils';
import type {
  NoteBlock,
  NoteBlockType,
  NoteItem,
  NoteSubjectSummary,
  NoteWithSubject,
} from '../../../models/sora';
import { Button, ConfirmDialog, EmptyState, Input, Select } from '../ui/primitives';
import { NoteReaderView } from './NoteReaderView';

const CATEGORIES = ['Cours', 'Fiche de révision', 'TD / TP', 'Examen', 'Résumé', 'Projet'];

interface AllNotesResponse {
  notes: NoteWithSubject[];
  subjects: NoteSubjectSummary[];
  archivedCount: number;
}

interface NotesWorkspaceProps {
  /** When provided, scopes the workspace to a single subject. When omitted, acts as the central "Mes notes" library across all subjects. */
  subjectId?: number;
  /** Optional note ID to open immediately in readable mode (e.g. from ?noteId=). */
  initialNoteId?: number | null;
  /** Incrementing trigger from parent header button to start a new note draft. */
  newNoteTrigger?: number;
}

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

function extractPlainPreview(blocks: NoteBlock[]): string {
  return blocks
    .map((b) => {
      if (b.type === 'table' && b.rows) {
        return b.rows.flat().filter(Boolean).join(' ');
      }
      return [b.content, b.caption].filter(Boolean).join(' ');
    })
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function AutoResizeTextarea({
  value,
  onChange,
  placeholder,
  className,
  minRows = 2,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  minRows?: number;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(el.scrollHeight, minRows * 24)}px`;
  }, [value, minRows]);

  return (
    <textarea
      ref={ref}
      rows={minRows}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className={className}
    />
  );
}

export function NotesWorkspace({ subjectId, initialNoteId, newNoteTrigger }: NotesWorkspaceProps) {
  const qc = useQueryClient();
  const isOnline = useOnlineStatus();
  const isGlobalLibrary = subjectId === undefined;

  const [showArchived, setShowArchived] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('Toutes');
  const [subjectFilter, setSubjectFilter] = useState<string>('all');

  const [activeNoteId, setActiveNoteId] = useState<number | null>(initialNoteId ?? null);
  const [isDraft, setIsDraft] = useState(false);
  const [draftSubjectId, setDraftSubjectId] = useState<number | null>(subjectId ?? null);
  const [viewMode, setViewMode] = useState<'read' | 'edit'>('read');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [mobileDetailOpen, setMobileDetailOpen] = useState(Boolean(initialNoteId));
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);

  // Editor & Reader state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Cours');
  const [blocks, setBlocks] = useState<NoteBlock[]>([]);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [saveState, setSaveState] = useState<'idle' | 'dirty' | 'saving' | 'saved' | 'offline-queued'>('idle');
  const [deleteTarget, setDeleteTarget] = useState<NoteItem | null>(null);

  const loadedVersionRef = useRef<number>(1);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);
  const appliedInitialNoteRef = useRef<number | null>(null);
  const lastNewNoteTriggerRef = useRef<number>(newNoteTrigger ?? 0);

  // Global library query (when subjectId is omitted)
  const globalQuery = useQuery({
    queryKey: ['all-notes', showArchived],
    queryFn: () =>
      apiRequest<AllNotesResponse>(`/api/notes?archived=${showArchived}`, {
        cacheKey: `all-notes-${showArchived}`,
      }),
    enabled: isGlobalLibrary,
  });

  // Single-subject notes query (when subjectId is provided)
  const subjectQuery = useQuery({
    queryKey: ['subject-notes', subjectId, showArchived],
    queryFn: () =>
      apiRequest<NoteItem[]>(`/api/subjects/${subjectId}/notes?archived=${showArchived}`, {
        cacheKey: `notes-${subjectId}-${showArchived}`,
      }),
    enabled: !isGlobalLibrary,
  });

  // Also check archived count for single-subject mode discreetly (optional)
  const subjectArchivedCountQuery = useQuery({
    queryKey: ['subject-notes', subjectId, true],
    queryFn: () =>
      apiRequest<NoteItem[]>(`/api/subjects/${subjectId}/notes?archived=true`, {
        cacheKey: `notes-${subjectId}-true`,
      }),
    enabled: !isGlobalLibrary && !showArchived,
  });

  const isLoading = isGlobalLibrary ? globalQuery.isLoading : subjectQuery.isLoading;

  const notes: Array<NoteItem | NoteWithSubject> = useMemo(() => {
    if (isGlobalLibrary) return globalQuery.data?.notes ?? [];
    return subjectQuery.data ?? [];
  }, [isGlobalLibrary, globalQuery.data, subjectQuery.data]);

  const subjects: NoteSubjectSummary[] = useMemo(
    () => (isGlobalLibrary ? globalQuery.data?.subjects ?? [] : []),
    [isGlobalLibrary, globalQuery.data]
  );

  const archivedCount = isGlobalLibrary
    ? globalQuery.data?.archivedCount ?? 0
    : showArchived
      ? notes.length
      : subjectArchivedCountQuery.data?.length ?? 0;

  // Close full-screen on Escape & lock background scroll while open
  useEffect(() => {
    if (!isFullscreen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen]);

  // Close the discreet optional "⋯" menu on click outside
  useEffect(() => {
    if (!moreMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [moreMenuOpen]);

  const filteredNotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return notes.filter((n) => {
      if (isGlobalLibrary && subjectFilter !== 'all' && String(n.subject_id) !== subjectFilter) {
        return false;
      }
      if (categoryFilter !== 'Toutes' && n.category !== categoryFilter) return false;
      if (!q) return true;
      const subName = 'subject_name' in n ? n.subject_name.toLowerCase() : '';
      return (
        n.title.toLowerCase().includes(q) ||
        n.plain_text.toLowerCase().includes(q) ||
        subName.includes(q)
      );
    });
  }, [notes, search, categoryFilter, subjectFilter, isGlobalLibrary]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) || null,
    [notes, activeNoteId]
  );

  const activeNoteWithSubject =
    activeNote && 'subject_name' in activeNote ? (activeNote as NoteWithSubject) : null;

  // Compute consecutive numbering for 'numbered' blocks in edit mode
  const blockNumbers = useMemo(() => {
    let counter = 0;
    return blocks.map((b) => {
      if (b.type === 'numbered') {
        counter += 1;
        return counter;
      }
      counter = 0;
      return 0;
    });
  }, [blocks]);

  const loadNoteIntoState = useCallback((note: NoteItem, targetMode: 'read' | 'edit' = 'read') => {
    setIsDraft(false);
    setActiveNoteId(note.id);
    setTitle(note.title);
    setCategory(note.category || 'Cours');
    setBlocks(parseBlocks(note.content_json));
    loadedVersionRef.current = note.version || 1;
    setHasUnsavedChanges(false);
    setSaveState('saved');
    setViewMode(targetMode);
    setMoreMenuOpen(false);
  }, []);

  // Honor ?noteId= deep link once notes load
  useEffect(() => {
    if (!initialNoteId || notes.length === 0 || appliedInitialNoteRef.current === initialNoteId) return;
    const target = notes.find((n) => n.id === initialNoteId);
    if (target) {
      appliedInitialNoteRef.current = initialNoteId;
      loadNoteIntoState(target, 'read');
      setMobileDetailOpen(true);
    }
  }, [initialNoteId, notes, loadNoteIntoState]);

  // Auto-select first saved note when loading (unless creating a draft)
  useEffect(() => {
    if (isDraft) return;
    if (!activeNoteId && notes.length > 0) {
      loadNoteIntoState(notes[0], 'read');
    } else if (activeNoteId && !notes.some((n) => n.id === activeNoteId)) {
      if (notes.length > 0) {
        loadNoteIntoState(notes[0], 'read');
      } else {
        setActiveNoteId(null);
      }
    }
  }, [notes, activeNoteId, isDraft, loadNoteIntoState]);

  const invalidateAllNoteCaches = useCallback(
    (targetSubjectId?: number) => {
      qc.invalidateQueries({ queryKey: ['all-notes'] });
      qc.invalidateQueries({ queryKey: ['student-dashboard'] });
      qc.invalidateQueries({ queryKey: ['favorites'] });
      if (targetSubjectId) {
        qc.invalidateQueries({ queryKey: ['subject-notes', targetSubjectId] });
        qc.invalidateQueries({ queryKey: ['subject-detail', targetSubjectId] });
      }
    },
    [qc]
  );

  const persistCurrentNote = useCallback(
    async (options?: {
      switchToRead?: boolean;
      silent?: boolean;
      overrideBlocks?: NoteBlock[];
    }): Promise<NoteItem | null> => {
      const switchToRead = options?.switchToRead ?? false;
      const silent = options?.silent ?? false;
      const blocksToSave = options?.overrideBlocks ?? blocks;
      const normalizedTitle = title.trim() || 'Note sans titre';

      setSaveState('saving');

      // Creating a brand-new note from draft
      if (isDraft) {
        const targetSubjectId = subjectId ?? draftSubjectId ?? subjects[0]?.id ?? null;
        if (!targetSubjectId) {
          setSaveState('dirty');
          toast.error('Sélectionne d’abord une matière pour ranger cette note.');
          return null;
        }
        if (!isOnline) {
          setSaveState('dirty');
          toast.error('Connexion requise pour créer une nouvelle note.');
          return null;
        }
        try {
          const created = await apiRequest<NoteItem>(`/api/subjects/${targetSubjectId}/notes`, {
            method: 'POST',
            body: JSON.stringify({
              title: normalizedTitle,
              category,
              blocks: blocksToSave,
            }),
          });

          if (isGlobalLibrary) {
            const subInfo = subjects.find((s) => s.id === targetSubjectId);
            const enrichedCreated: NoteWithSubject = {
              ...created,
              subject_name: subInfo?.name || 'Matière',
              subject_code: subInfo?.code || '',
              subject_color: subInfo?.color || '#2563EB',
              semester_name: subInfo?.semester_name || '',
              tu_code: '',
            };
            qc.setQueryData<AllNotesResponse>(['all-notes', false], (prev) =>
              prev
                ? {
                    ...prev,
                    notes: [enrichedCreated, ...prev.notes.filter((n) => n.id !== created.id)],
                  }
                : undefined
            );
          } else {
            qc.setQueryData<NoteItem[]>(['subject-notes', targetSubjectId, false], (prev = []) => [
              created,
              ...prev.filter((n) => n.id !== created.id),
            ]);
          }

          invalidateAllNoteCaches(targetSubjectId);

          if (showArchived) setShowArchived(false);
          setIsDraft(false);
          setActiveNoteId(created.id);
          setTitle(created.title);
          setCategory(created.category || category);
          setBlocks(parseBlocks(created.content_json));
          loadedVersionRef.current = created.version || 1;
          setHasUnsavedChanges(false);
          setSaveState('saved');
          if (switchToRead) setViewMode('read');
          if (!silent) toast.success('Note enregistrée dans Mes notes.');
          return created;
        } catch (err) {
          setSaveState('dirty');
          toast.error(err instanceof ApiError ? err.message : 'Impossible d’enregistrer la note.');
          return null;
        }
      }

      // Updating an existing saved note
      if (!activeNoteId) return null;
      const targetSubjectId = activeNote?.subject_id ?? subjectId ?? 0;

      const optimisticUpdateList = (updatedNote: NoteItem) => {
        if (isGlobalLibrary) {
          qc.setQueryData<AllNotesResponse>(['all-notes', showArchived], (prev) =>
            prev
              ? {
                  ...prev,
                  notes: prev.notes.map((n) => (n.id === updatedNote.id ? { ...n, ...updatedNote } : n)),
                }
              : undefined
          );
        } else if (subjectId) {
          qc.setQueryData<NoteItem[]>(['subject-notes', subjectId, showArchived], (prev = []) =>
            prev.map((n) => (n.id === updatedNote.id ? updatedNote : n))
          );
        }
      };

      if (!isOnline) {
        enqueueNoteMutation({
          noteId: activeNoteId,
          subjectId: targetSubjectId,
          title: normalizedTitle,
          category,
          blocks: blocksToSave,
          expectedVersion: loadedVersionRef.current,
          queuedAt: new Date().toISOString(),
        });
        if (activeNote) {
          optimisticUpdateList({
            ...activeNote,
            title: normalizedTitle,
            category,
            content_json: JSON.stringify(blocksToSave),
            plain_text: extractPlainPreview(blocksToSave),
            updated_at: new Date().toISOString(),
          });
        }
        setTitle(normalizedTitle);
        setHasUnsavedChanges(false);
        setSaveState('offline-queued');
        if (switchToRead) setViewMode('read');
        if (!silent) toast.success('Note enregistrée hors ligne (synchro automatique dès reconnexion).');
        return activeNote;
      }

      try {
        const updated = await apiRequest<NoteItem>(`/api/notes/${activeNoteId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: normalizedTitle,
            category,
            blocks: blocksToSave,
          }),
        });
        loadedVersionRef.current = updated.version;
        optimisticUpdateList(updated);
        invalidateAllNoteCaches(targetSubjectId);
        setTitle(updated.title);
        setHasUnsavedChanges(false);
        setSaveState('saved');
        if (switchToRead) setViewMode('read');
        if (!silent) toast.success('Note enregistrée.');
        return updated;
      } catch {
        enqueueNoteMutation({
          noteId: activeNoteId,
          subjectId: targetSubjectId,
          title: normalizedTitle,
          category,
          blocks: blocksToSave,
          expectedVersion: loadedVersionRef.current,
          queuedAt: new Date().toISOString(),
        });
        setHasUnsavedChanges(false);
        setSaveState('offline-queued');
        if (switchToRead) setViewMode('read');
        if (!silent) toast.info('Enregistrée localement en attente de synchronisation.');
        return activeNote;
      }
    },
    [
      activeNote,
      activeNoteId,
      blocks,
      category,
      draftSubjectId,
      invalidateAllNoteCaches,
      isDraft,
      isGlobalLibrary,
      isOnline,
      qc,
      showArchived,
      subjectId,
      subjects,
      title,
    ]
  );

  // Keyboard shortcut Ctrl+S / Cmd+S while editing
  useEffect(() => {
    if (viewMode !== 'edit' || (!activeNoteId && !isDraft)) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void persistCurrentNote({ switchToRead: true });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewMode, activeNoteId, isDraft, persistCurrentNote]);

  const handleSelectNote = async (note: NoteItem) => {
    if (note.id === activeNoteId && !isDraft) {
      setMobileDetailOpen(true);
      return;
    }
    if (viewMode === 'edit' && hasUnsavedChanges && !isDraft && activeNoteId) {
      await persistCurrentNote({ switchToRead: false, silent: true });
    }
    loadNoteIntoState(note, 'read');
    setMobileDetailOpen(true);
  };

  const startNewNoteDraft = useCallback(async () => {
    if (isGlobalLibrary && subjects.length === 0) {
      toast.info('Crée d’abord une matière dans ton parcours pour ranger ta note.');
      return;
    }
    if (viewMode === 'edit' && hasUnsavedChanges && !isDraft && activeNoteId) {
      await persistCurrentNote({ switchToRead: false, silent: true });
    }
    const defaultSubId =
      subjectId ??
      (subjectFilter !== 'all' ? Number(subjectFilter) : subjects[0]?.id ?? null);

    setIsDraft(true);
    setDraftSubjectId(defaultSubId);
    setActiveNoteId(null);
    setTitle('');
    setCategory(categoryFilter !== 'Toutes' ? categoryFilter : 'Cours');
    setBlocks([createBlock('paragraph')]);
    setHasUnsavedChanges(false);
    setSaveState('idle');
    setViewMode('edit');
    setMobileDetailOpen(true);
    setMoreMenuOpen(false);
    window.setTimeout(() => {
      titleInputRef.current?.focus();
    }, 40);
  }, [
    activeNoteId,
    categoryFilter,
    hasUnsavedChanges,
    isDraft,
    isGlobalLibrary,
    persistCurrentNote,
    subjectFilter,
    subjectId,
    subjects,
    viewMode,
  ]);

  // Allow parent page header button ("Nouvelle note") to trigger a draft
  useEffect(() => {
    if (newNoteTrigger && newNoteTrigger !== lastNewNoteTriggerRef.current) {
      lastNewNoteTriggerRef.current = newNoteTrigger;
      void startNewNoteDraft();
    }
  }, [newNoteTrigger, startNewNoteDraft]);

  const cancelDraftOrEdit = () => {
    if (isDraft) {
      setIsDraft(false);
      setHasUnsavedChanges(false);
      setSaveState('idle');
      if (notes.length > 0) {
        loadNoteIntoState(notes[0], 'read');
      } else {
        setActiveNoteId(null);
        setMobileDetailOpen(false);
      }
      return;
    }

    if (activeNote) {
      loadNoteIntoState(activeNote, 'read');
    }
  };

  const switchToMode = async (nextMode: 'read' | 'edit') => {
    if (nextMode === viewMode) return;
    if (nextMode === 'read') {
      if (isDraft || hasUnsavedChanges) {
        await persistCurrentNote({ switchToRead: true });
      } else {
        setViewMode('read');
      }
      return;
    }
    setViewMode('edit');
  };

  const markDirty = () => {
    setHasUnsavedChanges(true);
    setSaveState('dirty');
  };

  const handleTitleChange = (value: string) => {
    setTitle(value);
    markDirty();
  };

  const handleCategoryChange = (value: string) => {
    setCategory(value);
    markDirty();
  };

  const updateBlock = (id: string, patch: Partial<NoteBlock>) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
    markDirty();
  };

  const addBlock = (type: NoteBlockType) => {
    setBlocks((prev) => [...prev, createBlock(type)]);
    markDirty();
  };

  const removeBlock = (id: string) => {
    setBlocks((prev) => (prev.length > 1 ? prev.filter((b) => b.id !== id) : prev));
    markDirty();
  };

  const moveBlock = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= blocks.length) return;
    setBlocks((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
    markDirty();
  };

  // Interactive todo checkbox right inside Reading Mode
  const handleToggleTodoInReader = async (blockId: string, checked: boolean) => {
    const nextBlocks = blocks.map((b) => (b.id === blockId ? { ...b, checked } : b));
    setBlocks(nextBlocks);
    await persistCurrentNote({ switchToRead: true, silent: true, overrideBlocks: nextBlocks });
  };

  const togglePin = async (note: NoteItem) => {
    try {
      await apiRequest(`/api/notes/${note.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_pinned: note.is_pinned !== 1 }),
      });
      invalidateAllNoteCaches(note.subject_id);
    } catch {
      toast.error('Impossible de modifier l’épinglage.');
    }
  };

  const toggleArchive = async (note: NoteItem) => {
    setMoreMenuOpen(false);
    try {
      const willArchive = note.is_archived !== 1;
      await apiRequest(`/api/notes/${note.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_archived: willArchive }),
      });
      toast.success(willArchive ? 'Note déplacée dans les archives.' : 'Note restaurée dans vos notes actives.');
      invalidateAllNoteCaches(note.subject_id);
    } catch {
      toast.error('Erreur lors de la mise à jour.');
    }
  };

  const confirmDeleteNote = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/notes/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Note supprimée.');
      if (activeNoteId === deleteTarget.id) {
        setActiveNoteId(null);
        setMobileDetailOpen(false);
      }
      const deletedSubjectId = deleteTarget.subject_id;
      setDeleteTarget(null);
      invalidateAllNoteCaches(deletedSubjectId);
    } catch {
      toast.error('Suppression impossible.');
    }
  };

  const hasDetailPane = isDraft || Boolean(activeNote);
  const canCreateNew = !isGlobalLibrary || subjects.length > 0;
  const activeFilteredIndex = activeNote
    ? filteredNotes.findIndex((n) => n.id === activeNote.id)
    : -1;

  const openNoteFullscreen = async () => {
    if (isDraft || (viewMode === 'edit' && hasUnsavedChanges)) {
      const saved = await persistCurrentNote({ switchToRead: true });
      if (!saved) return;
    } else if (viewMode === 'edit') {
      setViewMode('read');
    }
    setMoreMenuOpen(false);
    setIsFullscreen(true);
  };

  const navigateFullscreenNote = (delta: -1 | 1) => {
    if (activeFilteredIndex < 0) return;
    const nextNote = filteredNotes[activeFilteredIndex + delta];
    if (nextNote) {
      loadNoteIntoState(nextNote, 'read');
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Left Column: Notes List (hidden on small screens when reading/editing a note) */}
      <div
        className={`min-w-0 space-y-3 print:hidden lg:col-span-4 ${
          mobileDetailOpen && hasDetailPane ? 'hidden lg:block' : 'block'
        }`}
      >
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isGlobalLibrary ? 'Rechercher dans mes notes...' : 'Rechercher une note...'}
              className="pl-9"
            />
          </div>
          {canCreateNew && (
            <Button
              variant="primary"
              size="md"
              onClick={() => void startNewNoteDraft()}
              className="shrink-0 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Nouvelle</span>
            </Button>
          )}
        </div>

        {/* Clean Filters (Subject in Global Library + Category) */}
        <div className={`grid gap-2 ${isGlobalLibrary && subjects.length > 0 ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {isGlobalLibrary && subjects.length > 0 && (
            <Select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              aria-label="Filtrer par matière"
              className="h-9 text-xs"
            >
              <option value="all">Toutes les matières</option>
              {subjects.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
          <Select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filtrer par catégorie"
            className="h-9 text-xs"
          >
            <option value="Toutes">Toutes les catégories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </div>

        {/* Quiet Optional Footer Links: Direct link to central Mes notes + Discreet Archives only if needed */}
        {(archivedCount > 0 || showArchived || !isGlobalLibrary) && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs">
            {!isGlobalLibrary ? (
              <Link
                to="/app/notes"
                className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline"
              >
                <NotebookPen className="h-3.5 w-3.5" />
                <span>Voir toutes mes notes</span>
              </Link>
            ) : (
              <span className="font-mono text-[11px] tabular-nums text-slate-400">
                {showArchived
                  ? `${filteredNotes.length} note${filteredNotes.length > 1 ? 's' : ''} archivée${filteredNotes.length > 1 ? 's' : ''}`
                  : `${filteredNotes.length} note${filteredNotes.length > 1 ? 's' : ''}`}
              </span>
            )}

            {(archivedCount > 0 || showArchived) && (
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 transition-colors hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
              >
                <Archive className="h-3.5 w-3.5" />
                {showArchived ? 'Retour aux notes actives' : `Archives (${archivedCount})`}
              </button>
            )}
          </div>
        )}

        <div className="max-h-[480px] space-y-2 overflow-y-auto pr-0.5 lg:max-h-[680px]">
          {isLoading ? (
            <div className="space-y-2">
              <div className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/50" />
              <div className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/50" />
            </div>
          ) : filteredNotes.length === 0 ? (
            isGlobalLibrary && subjects.length === 0 ? (
              <EmptyState
                title="Aucune matière pour ranger tes notes"
                description="Crée d’abord une matière dans ton parcours, puis toutes tes notes seront rassemblées ici."
                action={
                  <Link to="/app/academics?action=subject">
                    <Button variant="primary" size="sm">
                      <Plus className="h-4 w-4" />
                      Créer une matière
                    </Button>
                  </Link>
                }
              />
            ) : (
              <EmptyState
                title={showArchived ? 'Aucune note archivée' : 'Aucune note enregistrée'}
                description={
                  showArchived
                    ? 'L’archivage est optionnel. Tu n’as aucune note archivée pour le moment.'
                    : 'Prends une note de cours et enregistre-la pour la retrouver ici en un clic.'
                }
                action={
                  showArchived ? (
                    <Button variant="outline" size="sm" onClick={() => setShowArchived(false)}>
                      Retour aux notes actives
                    </Button>
                  ) : (
                    <Button variant="primary" size="sm" onClick={() => void startNewNoteDraft()}>
                      <Plus className="h-4 w-4" />
                      Prendre une note
                    </Button>
                  )
                }
              />
            )
          ) : (
            filteredNotes.map((note) => {
              const selected = !isDraft && note.id === activeNoteId;
              const withSub = 'subject_name' in note ? (note as NoteWithSubject) : null;
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => void handleSelectNote(note)}
                  className={`w-full rounded-xl border p-3.5 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-blue-500 bg-accent-soft/60 dark:border-blue-500 dark:bg-blue-950/30'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#0D1526] dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">
                      {note.title}
                    </p>
                    {note.is_pinned === 1 && <Pin className="h-3.5 w-3.5 shrink-0 text-accent" />}
                  </div>

                  {withSub && (
                    <p className="mt-1 flex items-center gap-1.5 truncate text-xs font-medium text-slate-600 dark:text-slate-300">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: withSub.subject_color || '#2563EB' }}
                      />
                      <span className="truncate">{withSub.subject_name}</span>
                    </p>
                  )}

                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    {note.plain_text || 'Note vide'}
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

      {/* Right Column: Readable Note Viewer & Block Editor */}
      <div
        className={`min-w-0 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1526] print:col-span-12 print:border-0 print:bg-white lg:col-span-8 ${
          mobileDetailOpen && hasDetailPane ? 'block' : 'hidden lg:block'
        }`}
      >
        {!hasDetailPane ? (
          <div className="flex min-h-[360px] items-center justify-center p-6 text-center sm:min-h-[460px] sm:p-8">
            <div className="max-w-sm">
              <p className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Toutes tes notes, rangées et lisibles
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                {canCreateNew
                  ? 'Sélectionne une note dans la liste pour la lire confortablement, ou rédige une nouvelle fiche.'
                  : 'Commence par créer une matière dans ton parcours académique pour pouvoir enregistrer et retrouver toutes tes notes ici.'}
              </p>
              {canCreateNew ? (
                <Button
                  variant="primary"
                  size="md"
                  className="mt-5"
                  onClick={() => void startNewNoteDraft()}
                >
                  <Plus className="h-4 w-4" />
                  Prendre une note
                </Button>
              ) : (
                <Link to="/app/academics?action=subject" className="mt-5 inline-block">
                  <Button variant="primary" size="md">
                    <Plus className="h-4 w-4" />
                    Créer ma première matière
                  </Button>
                </Link>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col">
            {/* Top Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 px-4 py-3 print:hidden dark:border-slate-800 sm:px-5">
              <div className="flex flex-wrap items-center gap-2">
                {/* Mobile Back to Notes List */}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setMobileDetailOpen(false)}
                  className="lg:hidden whitespace-nowrap shrink-0"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>Notes</span>
                </Button>

                {/* Read / Edit Segmented Switch for Saved Notes */}
                {!isDraft && activeNote && (
                  <div
                    role="tablist"
                    aria-label="Mode d’affichage de la note"
                    className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-900/60"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={viewMode === 'read'}
                      onClick={() => void switchToMode('read')}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        viewMode === 'read'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                          : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      <span>Lecture</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={viewMode === 'edit'}
                      onClick={() => void switchToMode('edit')}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        viewMode === 'edit'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                          : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                      }`}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span>Édition</span>
                    </button>
                  </div>
                )}

                {/* Subject Shortcut when viewing a note in Global Library */}
                {viewMode === 'read' && activeNoteWithSubject && (
                  <Link
                    to={`/app/subjects/${activeNoteWithSubject.subject_id}?tab=notes`}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-accent dark:text-slate-400 dark:hover:text-blue-400"
                    title="Ouvrir la matière"
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: activeNoteWithSubject.subject_color || '#2563EB' }}
                    />
                    <span className="max-w-[160px] truncate">{activeNoteWithSubject.subject_name}</span>
                  </Link>
                )}

                {/* Quiet Save Status Text */}
                {viewMode === 'edit' && (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {saveState === 'saving' && 'Enregistrement...'}
                    {saveState === 'dirty' && 'Modifications non enregistrées'}
                    {saveState === 'saved' && !isDraft && (
                      <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                        <Check className="h-3.5 w-3.5" /> Enregistrée
                      </span>
                    )}
                    {saveState === 'offline-queued' && (
                      <span className="text-amber-600 dark:text-amber-400">Synchro hors ligne en attente</span>
                    )}
                    {isDraft && saveState === 'idle' && 'Nouvelle note'}
                  </span>
                )}
              </div>

              {/* Right Side Contextual Actions */}
              <div className="flex flex-wrap items-center gap-1.5">
                {viewMode === 'edit' ? (
                  <>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={cancelDraftOrEdit}
                      className="whitespace-nowrap shrink-0"
                    >
                      Annuler
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={saveState === 'saving'}
                      onClick={() => void openNoteFullscreen()}
                      className="whitespace-nowrap shrink-0"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                      <span>Ouvrir les notes</span>
                    </Button>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={saveState === 'saving'}
                      onClick={() => void persistCurrentNote({ switchToRead: true })}
                      className="whitespace-nowrap shrink-0"
                    >
                      <Save className="h-3.5 w-3.5" />
                      <span>{saveState === 'saving' ? 'Enregistrement...' : 'Enregistrer'}</span>
                    </Button>
                  </>
                ) : (
                  activeNote && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void openNoteFullscreen()}
                        className="whitespace-nowrap shrink-0"
                      >
                        <Maximize2 className="h-3.5 w-3.5" />
                        <span>Ouvrir les notes</span>
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => setViewMode('edit')}
                        className="whitespace-nowrap shrink-0"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>Modifier</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => void togglePin(activeNote)}
                        className="whitespace-nowrap shrink-0"
                      >
                        <Pin className={`h-3.5 w-3.5 ${activeNote.is_pinned === 1 ? 'text-accent' : ''}`} />
                        <span className="hidden sm:inline">
                          {activeNote.is_pinned === 1 ? 'Épinglée' : 'Épingler'}
                        </span>
                      </Button>

                      {/* If currently archived, show direct Restore button */}
                      {activeNote.is_archived === 1 && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => void toggleArchive(activeNote)}
                          className="whitespace-nowrap shrink-0"
                        >
                          <ArchiveRestore className="h-3.5 w-3.5" />
                          <span>Restaurer</span>
                        </Button>
                      )}

                      {/* Discreet Optional Overflow Menu (Archive is optional + Delete) */}
                      <div ref={moreMenuRef} className="relative">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Plus d’options"
                          aria-expanded={moreMenuOpen}
                          onClick={() => setMoreMenuOpen((open) => !open)}
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>

                        {moreMenuOpen && (
                          <div className="absolute right-0 z-20 mt-1.5 w-48 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg dark:border-slate-700 dark:bg-[#0D1526]">
                            {activeNoteWithSubject && (
                              <Link
                                to={`/app/subjects/${activeNoteWithSubject.subject_id}`}
                                onClick={() => setMoreMenuOpen(false)}
                                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                              >
                                <FolderOpen className="h-3.5 w-3.5 text-slate-400" />
                                <span>Ouvrir la matière</span>
                              </Link>
                            )}
                            <button
                              type="button"
                              onClick={() => void toggleArchive(activeNote)}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              {activeNote.is_archived === 1 ? (
                                <>
                                  <ArchiveRestore className="h-3.5 w-3.5 text-slate-400" />
                                  <span>Restaurer la note</span>
                                </>
                              ) : (
                                <>
                                  <Archive className="h-3.5 w-3.5 text-slate-400" />
                                  <span>Archiver (optionnel)</span>
                                </>
                              )}
                            </button>
                            <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                            <button
                              type="button"
                              onClick={() => {
                                setMoreMenuOpen(false);
                                setDeleteTarget(activeNote);
                              }}
                              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>Supprimer</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </>
                  )
                )}
              </div>
            </div>

            {/* MODE LECTURE: Clean, High-Legibility Document View */}
            {viewMode === 'read' && activeNote ? (
              <NoteReaderView
                note={activeNote}
                title={title}
                category={category}
                blocks={blocks}
                onEdit={() => setViewMode('edit')}
                onToggleTodo={(blockId, checked) => void handleToggleTodoInReader(blockId, checked)}
              />
            ) : (
              /* MODE ÉDITION: Clean Structured Block Editor */
              <>
                {/* Formatting Block Toolbar */}
                <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-100 bg-slate-50/70 px-3 py-2 no-scrollbar dark:border-slate-800 dark:bg-slate-900/40 sm:flex-wrap sm:px-4">
                  {[
                    { type: 'h1' as NoteBlockType, label: 'Titre 1', icon: Heading1 },
                    { type: 'h2' as NoteBlockType, label: 'Titre 2', icon: Heading2 },
                    { type: 'h3' as NoteBlockType, label: 'Section', icon: Heading3 },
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
                        title={`Ajouter : ${tool.label}`}
                        className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{tool.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Editable Document Canvas */}
                <div className="space-y-5 p-4 sm:p-6 lg:px-8">
                  <div className="flex flex-col gap-3">
                    <input
                      ref={titleInputRef}
                      type="text"
                      value={title}
                      onChange={(e) => handleTitleChange(e.target.value)}
                      placeholder="Titre de la note..."
                      className="min-w-0 w-full border-0 bg-transparent font-display text-xl font-bold text-[#0B162C] placeholder:text-slate-300 focus:outline-none dark:text-white dark:placeholder:text-slate-600 sm:text-2xl"
                    />
                    <div className="flex flex-wrap items-center gap-2.5">
                      {isDraft && isGlobalLibrary && subjects.length > 0 && (
                        <Select
                          value={String(draftSubjectId ?? subjects[0]?.id ?? '')}
                          onChange={(e) => {
                            setDraftSubjectId(Number(e.target.value));
                            markDirty();
                          }}
                          aria-label="Matière associée"
                          className="h-9 w-full text-xs sm:w-56"
                        >
                          {subjects.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </Select>
                      )}
                      <Select
                        value={category}
                        onChange={(e) => handleCategoryChange(e.target.value)}
                        aria-label="Catégorie de la note"
                        className="h-9 w-full text-xs sm:w-44"
                      >
                        {CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800/80">
                    {blocks.map((block, index) => (
                      <div
                        key={block.id}
                        className="group relative flex items-start gap-2 rounded-lg py-0.5 transition-colors"
                      >
                        <div className="min-w-0 flex-1">
                          {block.type === 'h1' && (
                            <input
                              value={block.content}
                              onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                              placeholder="Grand titre..."
                              className="w-full bg-transparent font-display text-xl font-bold text-slate-900 placeholder:text-slate-300 focus:outline-none dark:text-white dark:placeholder:text-slate-600"
                            />
                          )}
                          {block.type === 'h2' && (
                            <input
                              value={block.content}
                              onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                              placeholder="Sous-titre..."
                              className="w-full bg-transparent font-display text-lg font-semibold text-slate-900 placeholder:text-slate-300 focus:outline-none dark:text-white dark:placeholder:text-slate-600"
                            />
                          )}
                          {block.type === 'h3' && (
                            <input
                              value={block.content}
                              onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                              placeholder="Section..."
                              className="w-full bg-transparent font-display text-base font-semibold text-slate-800 placeholder:text-slate-300 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-600"
                            />
                          )}
                          {block.type === 'paragraph' && (
                            <AutoResizeTextarea
                              minRows={3}
                              value={block.content}
                              onChange={(val) => updateBlock(block.id, { content: val })}
                              placeholder="Rédige ta note de cours ici..."
                              className="w-full resize-none overflow-hidden bg-transparent text-[15px] leading-relaxed text-slate-700 placeholder:text-slate-400 focus:outline-none dark:text-slate-200 dark:placeholder:text-slate-500"
                            />
                          )}
                          {block.type === 'bullet' && (
                            <div className="flex items-start gap-2.5">
                              <span className="mt-1 text-slate-400">•</span>
                              <input
                                value={block.content}
                                onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                                placeholder="Élément de liste..."
                                className="w-full bg-transparent text-[15px] leading-relaxed text-slate-700 placeholder:text-slate-400 focus:outline-none dark:text-slate-200 dark:placeholder:text-slate-500"
                              />
                            </div>
                          )}
                          {block.type === 'numbered' && (
                            <div className="flex items-start gap-2.5">
                              <span className="mt-1 font-mono text-xs tabular-nums text-slate-400">
                                {blockNumbers[index]}.
                              </span>
                              <input
                                value={block.content}
                                onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                                placeholder="Étape numérotée..."
                                className="w-full bg-transparent text-[15px] leading-relaxed text-slate-700 placeholder:text-slate-400 focus:outline-none dark:text-slate-200 dark:placeholder:text-slate-500"
                              />
                            </div>
                          )}
                          {block.type === 'todo' && (
                            <div className="flex items-center gap-2.5">
                              <input
                                type="checkbox"
                                checked={Boolean(block.checked)}
                                onChange={(e) => updateBlock(block.id, { checked: e.target.checked })}
                                className="h-4 w-4 rounded border-slate-300 cursor-pointer"
                              />
                              <input
                                value={block.content}
                                onChange={(e) => updateBlock(block.id, { content: e.target.value })}
                                placeholder="Point à réviser..."
                                className={`w-full bg-transparent text-[15px] focus:outline-none ${
                                  block.checked
                                    ? 'line-through text-slate-400'
                                    : 'text-slate-700 dark:text-slate-200'
                                }`}
                              />
                            </div>
                          )}
                          {block.type === 'quote' && (
                            <div className="rounded-xl border border-slate-200/90 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-900/60">
                              <AutoResizeTextarea
                                minRows={2}
                                value={block.content}
                                onChange={(val) => updateBlock(block.id, { content: val })}
                                placeholder="Citation, définition ou théorème important..."
                                className="w-full resize-none overflow-hidden bg-transparent text-[15px] italic leading-relaxed text-slate-700 placeholder:text-slate-400 focus:outline-none dark:text-slate-200"
                              />
                            </div>
                          )}
                          {block.type === 'code' && (
                            <div className="overflow-hidden rounded-xl border border-slate-200 bg-[#0B162C] text-slate-100 dark:border-slate-700">
                              <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5">
                                <input
                                  value={block.language || 'code'}
                                  onChange={(e) => updateBlock(block.id, { language: e.target.value })}
                                  className="w-32 bg-transparent font-mono text-[11px] text-blue-300 focus:outline-none"
                                  placeholder="langage"
                                />
                              </div>
                              <AutoResizeTextarea
                                minRows={4}
                                value={block.content}
                                onChange={(val) => updateBlock(block.id, { content: val })}
                                placeholder="// Code ou formule..."
                                className="w-full resize-none overflow-hidden bg-transparent p-3.5 font-mono text-xs leading-relaxed text-slate-100 focus:outline-none"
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
                                        <td
                                          key={cIdx}
                                          className="border border-slate-200 p-1 dark:border-slate-700"
                                        >
                                          <input
                                            value={cell}
                                            onChange={(e) => {
                                              const nextRows = block.rows!.map((r, ri) =>
                                                ri === rIdx
                                                  ? r.map((c, ci) => (ci === cIdx ? e.target.value : c))
                                                  : r
                                              );
                                              updateBlock(block.id, { rows: nextRows });
                                            }}
                                            className={`min-w-[90px] w-full bg-transparent px-2 py-1 focus:outline-none ${
                                              rIdx === 0
                                                ? 'font-semibold text-slate-900 dark:text-white'
                                                : 'text-slate-700 dark:text-slate-300'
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
                                      rows: [
                                        ...block.rows!,
                                        new Array(block.rows![0]?.length || 3).fill(''),
                                      ],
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

                        {/* Subtle Block Controls (Move Up/Down + Delete) */}
                        <div className="mt-0.5 flex shrink-0 items-center gap-0.5 opacity-80 transition-opacity lg:opacity-0 lg:group-hover:opacity-100">
                          {blocks.length > 1 && (
                            <>
                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() => moveBlock(index, -1)}
                                aria-label="Monter le bloc"
                                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={index === blocks.length - 1}
                                onClick={() => moveBlock(index, 1)}
                                aria-label="Descendre le bloc"
                                className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800 dark:hover:text-slate-200 cursor-pointer"
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => removeBlock(block.id)}
                            aria-label="Supprimer le bloc"
                            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/40 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Bottom Editor Footer with Convenient Save & Read Button */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4 dark:border-slate-800/80">
                    <p className="text-xs text-slate-400">
                      Astuce : appuie sur{' '}
                      <kbd className="font-mono text-slate-500 dark:text-slate-300">Ctrl+S</kbd> pour
                      enregistrer et passer en mode lecture.
                    </p>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={cancelDraftOrEdit}
                        className="whitespace-nowrap shrink-0"
                      >
                        Annuler
                      </Button>
                      <Button
                        variant="primary"
                        size="md"
                        disabled={saveState === 'saving'}
                        onClick={() => void persistCurrentNote({ switchToRead: true })}
                        className="whitespace-nowrap shrink-0"
                      >
                        <Save className="h-4 w-4" />
                        <span>
                          {saveState === 'saving' ? 'Enregistrement...' : 'Enregistrer et lire'}
                        </span>
                      </Button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Full-Screen Note Reading Overlay */}
      {isFullscreen && activeNote && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Lecture plein écran : ${title || activeNote.title}`}
          className="fixed inset-0 z-50 flex flex-col bg-white dark:bg-[#090F1D]"
        >
          <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-md print:hidden dark:border-slate-800 dark:bg-[#0D1526]/95 sm:h-16 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsFullscreen(false)}
                className="whitespace-nowrap shrink-0"
              >
                <Minimize2 className="h-4 w-4" />
                <span className="hidden sm:inline">Quitter le plein écran</span>
              </Button>
              <span className="hidden h-4 w-px bg-slate-200 dark:bg-slate-700 sm:block" aria-hidden="true" />
              <div className="min-w-0">
                <p className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">
                  {title.trim() || activeNote.title}
                </p>
                {activeNoteWithSubject && (
                  <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {activeNoteWithSubject.subject_name} · {category}
                  </p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {filteredNotes.length > 1 && activeFilteredIndex >= 0 && (
                <div className="mr-1 hidden items-center gap-1 sm:flex">
                  <button
                    type="button"
                    disabled={activeFilteredIndex <= 0}
                    onClick={() => navigateFullscreenNote(-1)}
                    aria-label="Note précédente"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-35 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="px-1.5 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                    {activeFilteredIndex + 1}/{filteredNotes.length}
                  </span>
                  <button
                    type="button"
                    disabled={activeFilteredIndex >= filteredNotes.length - 1}
                    onClick={() => navigateFullscreenNote(1)}
                    aria-label="Note suivante"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-35 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              )}

              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setIsFullscreen(false);
                  setViewMode('edit');
                }}
                className="whitespace-nowrap shrink-0"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>Modifier</span>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Fermer le plein écran"
                onClick={() => setIsFullscreen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </header>

          <div className="flex-1 overflow-y-auto bg-[#F8FAFC] dark:bg-[#090F1D] print:bg-white">
            <div className="mx-auto my-0 min-h-full max-w-4xl bg-white shadow-xs dark:bg-[#0D1526] sm:my-8 sm:min-h-0 sm:rounded-2xl sm:border sm:border-slate-200 dark:sm:border-slate-800 print:my-0 print:border-0 print:shadow-none">
              <NoteReaderView
                note={activeNote}
                title={title}
                category={category}
                blocks={blocks}
                onEdit={() => {
                  setIsFullscreen(false);
                  setViewMode('edit');
                }}
                onToggleTodo={(blockId, checked) => void handleToggleTodoInReader(blockId, checked)}
              />
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDeleteNote()}
        title="Supprimer cette note ?"
        message={`La note « ${deleteTarget?.title || ''} » sera définitivement supprimée.`}
      />
    </div>
  );
}
