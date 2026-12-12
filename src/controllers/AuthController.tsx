import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { apiRequest, ApiError, setAuthToken } from '../models/apiClient';
import {
  clearOfflineCache,
  getOfflineQueue,
  removeQueuedMutation,
  type SyncConflict,
} from '../models/offlineSyncModel';
import { useOnlineStatus } from './usePWAController';
import type { AcademicProfile, AuthUser, NoteItem } from '../models/sora';
import { Button, Modal } from '../views/components/ui/primitives';

interface AuthContextValue {
  user: AuthUser | null;
  profile: AcademicProfile | null;
  isAuthenticated: boolean;
  pendingVerificationToken: string | null;
  themeMode: 'light' | 'dark' | 'system';
  themeAccent: string;
  pendingSyncCount: number;
  setSession: (payload: {
    token: string;
    user: AuthUser;
    profile: AcademicProfile | null;
    verificationToken?: string;
  }) => void;
  refreshMe: () => Promise<void>;
  updateUserLocal: (user: AuthUser, profile?: AcademicProfile | null) => void;
  applyTheme: (mode: 'light' | 'dark' | 'system', accent?: string) => void;
  logout: () => Promise<void>;
  triggerSyncNow: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function applyThemeToDom(mode: 'light' | 'dark' | 'system', accent: string) {
  const root = document.documentElement;
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = mode === 'dark' || (mode === 'system' && prefersDark);
  root.classList.toggle('dark', isDark);
  root.setAttribute('data-accent', accent || 'electric-blue');
  try {
    localStorage.setItem('sora_theme_pref', JSON.stringify({ mode, accent }));
  } catch {
    // ignore
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<AcademicProfile | null>(null);
  const [pendingVerificationToken, setPendingVerificationToken] = useState<string | null>(null);
  const [themeMode, setThemeMode] = useState<'light' | 'dark' | 'system'>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('sora_theme_pref') || '{}') as { mode?: string };
      if (saved.mode === 'light' || saved.mode === 'dark' || saved.mode === 'system') return saved.mode;
    } catch {
      // ignore
    }
    return 'light';
  });
  const [themeAccent, setThemeAccent] = useState<string>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('sora_theme_pref') || '{}') as { accent?: string };
      return saved.accent || 'electric-blue';
    } catch {
      return 'electric-blue';
    }
  });
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() => getOfflineQueue().length);
  const [conflict, setConflict] = useState<SyncConflict | null>(null);
  const isOnline = useOnlineStatus();

  useEffect(() => {
    applyThemeToDom(themeMode, themeAccent);
  }, [themeMode, themeAccent]);

  const applyTheme = useCallback(
    (mode: 'light' | 'dark' | 'system', accent?: string) => {
      const nextAccent = accent ?? themeAccent;
      setThemeMode(mode);
      setThemeAccent(nextAccent);
      applyThemeToDom(mode, nextAccent);
    },
    [themeAccent]
  );

  const setSession = useCallback(
    (payload: {
      token: string;
      user: AuthUser;
      profile: AcademicProfile | null;
      verificationToken?: string;
    }) => {
      setAuthToken(payload.token);
      setUser(payload.user);
      setProfile(payload.profile);
      if (payload.verificationToken) {
        setPendingVerificationToken(payload.verificationToken);
      }
      if (payload.user.themeMode) {
        setThemeMode(payload.user.themeMode);
        setThemeAccent(payload.user.themeAccent || 'electric-blue');
      }
    },
    []
  );

  const refreshMe = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: AuthUser; profile: AcademicProfile | null }>('/api/auth/me');
      setUser(data.user);
      setProfile(data.profile);
    } catch {
      // Keep current state if offline
    }
  }, []);

  const updateUserLocal = useCallback((nextUser: AuthUser, nextProfile?: AcademicProfile | null) => {
    setUser(nextUser);
    if (nextProfile !== undefined) setProfile(nextProfile);
    if (nextUser.emailVerifiedAt) setPendingVerificationToken(null);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore network error during logout
    }
    setAuthToken(null);
    setUser(null);
    setProfile(null);
    setPendingVerificationToken(null);
    clearOfflineCache();
    setPendingSyncCount(0);
  }, []);

  const triggerSyncNow = useCallback(async () => {
    if (!user) return;
    const queue = getOfflineQueue();
    setPendingSyncCount(queue.length);
    if (queue.length === 0) return;

    let synced = 0;
    for (const item of queue) {
      try {
        await apiRequest(`/api/notes/${item.noteId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: item.title,
            category: item.category,
            blocks: item.blocks,
            expected_version: item.expectedVersion,
          }),
        });
        removeQueuedMutation(item.noteId);
        synced += 1;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409 && err.payload?.serverNote) {
          setConflict({ local: item, server: err.payload.serverNote as NoteItem });
          break;
        }
        break;
      }
    }
    const remaining = getOfflineQueue().length;
    setPendingSyncCount(remaining);
    if (synced > 0) {
      toast.success(`${synced} note${synced > 1 ? 's' : ''} synchronisée${synced > 1 ? 's' : ''} avec le serveur.`);
    }
  }, [user]);

  useEffect(() => {
    if (isOnline && user) {
      void triggerSyncNow();
    }
  }, [isOnline, user, triggerSyncNow]);

  const resolveConflictKeepLocal = async () => {
    if (!conflict) return;
    try {
      await apiRequest(`/api/notes/${conflict.local.noteId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: conflict.local.title,
          category: conflict.local.category,
          blocks: conflict.local.blocks,
        }),
      });
      removeQueuedMutation(conflict.local.noteId);
      setConflict(null);
      toast.success('Votre version hors connexion a été enregistrée.');
      void triggerSyncNow();
    } catch {
      toast.error('Impossible de résoudre le conflit pour le moment.');
    }
  };

  const resolveConflictKeepServer = () => {
    if (!conflict) return;
    removeQueuedMutation(conflict.local.noteId);
    setConflict(null);
    setPendingSyncCount(getOfflineQueue().length);
    toast.info('La version serveur a été conservée.');
    void triggerSyncNow();
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        isAuthenticated: Boolean(user),
        pendingVerificationToken,
        themeMode,
        themeAccent,
        pendingSyncCount,
        setSession,
        refreshMe,
        updateUserLocal,
        applyTheme,
        logout,
        triggerSyncNow,
      }}
    >
      {children}

      <Modal
        open={Boolean(conflict)}
        onClose={() => setConflict(null)}
        title="Conflit de synchronisation détecté"
        description="Cette note a été modifiée à la fois hors connexion et sur le serveur. Choisissez la version à conserver."
        maxWidth="max-w-lg"
      >
        {conflict && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">Votre brouillon local</p>
                <p className="mt-1 text-sm font-medium text-slate-800 dark:text-slate-200">{conflict.local.title}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {conflict.local.blocks.length} bloc{conflict.local.blocks.length > 1 ? 's' : ''}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 p-3.5 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">Version serveur (v{conflict.server.version})</p>
                <p className="mt-1 text-sm font-medium text-slate-800 dark:text-slate-200">{conflict.server.title}</p>
                <p className="mt-1 line-clamp-2 text-xs text-slate-500">{conflict.server.plain_text || 'Contenu serveur'}</p>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2.5 pt-2">
              <Button variant="outline" onClick={resolveConflictKeepServer}>
                Conserver la version serveur
              </Button>
              <Button variant="primary" onClick={resolveConflictKeepLocal}>
                Appliquer ma version locale
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
