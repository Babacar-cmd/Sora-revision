import type { NoteBlock, NoteItem } from '../types/sora';

const QUEUE_KEY = 'sora_offline_note_queue_v1';
const CACHE_PREFIX = 'sora_offline_cache_v1:';

export interface OfflineNoteMutation {
  noteId: number;
  subjectId: number;
  title: string;
  category: string;
  blocks: NoteBlock[];
  expectedVersion: number;
  queuedAt: string;
}

export interface SyncConflict {
  local: OfflineNoteMutation;
  server: NoteItem;
}

export function saveOfflineSnapshot<T>(key: string, data: T): void {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ data, savedAt: Date.now() }));
  } catch {
    // Quota exceeded or unavailable
  }
}

export function loadOfflineSnapshot<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { data: T };
    return parsed.data;
  } catch {
    return null;
  }
}

export function getOfflineQueue(): OfflineNoteMutation[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as OfflineNoteMutation[]) : [];
  } catch {
    return [];
  }
}

export function enqueueNoteMutation(mutation: OfflineNoteMutation): void {
  const queue = getOfflineQueue().filter((item) => item.noteId !== mutation.noteId);
  queue.push(mutation);
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // ignore
  }
}

export function removeQueuedMutation(noteId: number): void {
  const queue = getOfflineQueue().filter((item) => item.noteId !== noteId);
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // ignore
  }
}

export function clearOfflineCache(): void {
  try {
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith(CACHE_PREFIX) || k === QUEUE_KEY) {
        localStorage.removeItem(k);
      }
    });
  } catch {
    // ignore
  }
}
