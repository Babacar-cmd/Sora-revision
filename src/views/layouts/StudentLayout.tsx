import React, { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Bell,
  Bookmark,
  CheckCircle2,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Moon,
  Search,
  Settings,
  Shield,
  Sun,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError } from '../../models/apiClient';
import { useAuth } from '../../controllers/AuthController';
import { cn, getInitials } from '../../lib/utils';
import { Button, OfflineBanner, PWAInstallButton, SoraLogo } from '../components/ui/primitives';
import type { AuthUser } from '../../models/sora';

const NAV_ITEMS = [
  { to: '/app', label: 'Tableau de bord', icon: LayoutDashboard, end: true },
  { to: '/app/academics', label: 'Parcours', icon: FolderKanban, end: false },
  { to: '/app/favorites', label: 'Favoris', icon: Bookmark, end: false },
  { to: '/app/search', label: 'Recherche', icon: Search, end: false },
  { to: '/app/notifications', label: 'Notifications', icon: Bell, end: false },
  { to: '/app/settings', label: 'Paramètres', icon: Settings, end: false },
];

export function StudentLayout() {
  const {
    user,
    profile,
    pendingVerificationToken,
    themeMode,
    applyTheme,
    logout,
    updateUserLocal,
    pendingSyncCount,
  } = useAuth();
  const navigate = useNavigate();
  const [verifying, setVerifying] = useState(false);

  const { data: notifData } = useQuery({
    queryKey: ['notifications'],
    queryFn: () => apiRequest<{ unreadCount: number }>('/api/notifications', { cacheKey: 'notifications' }),
    refetchInterval: 30000,
  });

  const unreadCount = notifData?.unreadCount || 0;
  const isDark =
    themeMode === 'dark' ||
    (themeMode === 'system' && typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  const handleLogout = async () => {
    await logout();
    toast.success('Vous êtes déconnecté.');
    navigate('/');
  };

  const handleVerifyEmail = async () => {
    if (!pendingVerificationToken) return;
    setVerifying(true);
    try {
      const res = await apiRequest<{ verified: boolean; user: AuthUser }>('/api/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token: pendingVerificationToken }),
      });
      updateUserLocal(res.user);
      toast.success('Adresse e-mail vérifiée avec succès.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Vérification impossible.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#F6F8FC] text-slate-900 dark:bg-[#090F1D] dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1526] lg:flex">
        <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5 dark:border-slate-800">
          <Link to="/app">
            <SoraLogo />
          </Link>
          <button
            type="button"
            onClick={() => applyTheme(isDark ? 'light' : 'dark')}
            aria-label="Changer le thème"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>

        {/* User Academic Summary */}
        <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B162C] font-display text-sm font-bold text-white dark:bg-blue-600">
              {getInitials(user?.firstName, user?.lastName)}
            </div>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                {user?.firstName} {user?.lastName}
              </p>
              <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                {profile?.study_level || 'Étudiant'} · {profile?.current_academic_year || '2026-2027'}
              </p>
            </div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-accent-soft text-accent'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
                  )
                }
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.to === '/app/notifications' && unreadCount > 0 && (
                  <span className="font-mono text-xs font-semibold tabular-nums text-accent">{unreadCount}</span>
                )}
              </NavLink>
            );
          })}

          {user?.roleSlug === 'admin' && (
            <div className="pt-4">
              <p className="px-3 pb-1.5 text-[11px] font-medium text-slate-400">Supervision</p>
              <Link
                to="/admin"
                className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium text-[#0B162C] transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:hover:bg-slate-800"
              >
                <Shield className="h-4 w-4 text-accent" />
                <span>Espace Administrateur</span>
              </Link>
            </div>
          )}
        </nav>

        <div className="space-y-2 border-t border-slate-100 p-4 dark:border-slate-800">
          <PWAInstallButton variant="outline" size="sm" className="w-full" />
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-red-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-red-400 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Déconnexion</span>
          </button>
        </div>
      </aside>

      {/* Mobile & Tablet Compact Top Bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3.5 backdrop-blur-md dark:border-slate-800 dark:bg-[#0D1526]/95 sm:px-5 lg:hidden">
        <Link to="/app" className="shrink-0">
          <SoraLogo size="md" />
        </Link>
        <div className="flex items-center gap-1">
          <span className="hidden sm:inline-flex">
            <PWAInstallButton variant="ghost" size="sm" />
          </span>
          <button
            type="button"
            onClick={() => applyTheme(isDark ? 'light' : 'dark')}
            aria-label="Changer le thème"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          {user?.roleSlug === 'admin' && (
            <Link
              to="/admin"
              aria-label="Espace Administrateur"
              className="flex h-10 w-10 items-center justify-center rounded-lg text-accent hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Shield className="h-5 w-5" />
            </Link>
          )}
          <Link
            to="/app/notifications"
            aria-label="Notifications"
            className="relative flex h-10 w-10 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Bell className="h-5 w-5" />
            {unreadCount > 0 && (
              <span className="absolute right-1.5 top-1.5 font-mono text-[10px] font-bold tabular-nums text-accent">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </Link>
          <Link
            to="/app/settings"
            aria-label="Profil et paramètres"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0B162C] font-display text-xs font-bold text-white dark:bg-blue-600"
          >
            {getInitials(user?.firstName, user?.lastName)}
          </Link>
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className="min-w-0 lg:pl-64">
        <div className="mx-auto w-full max-w-6xl px-3.5 py-5 pb-24 sm:px-6 sm:py-6 lg:px-8 lg:pb-10">
          {!user?.emailVerifiedAt && pendingVerificationToken && (
            <div className="mb-5 flex flex-col items-start justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-xs text-blue-950 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-100 sm:flex-row sm:items-center">
              <div className="flex items-start gap-2.5 sm:items-center">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400 sm:mt-0" />
                <span className="break-words">
                  Confirme ton adresse e-mail (<strong className="break-all">{user?.email}</strong>) pour sécuriser la récupération de ton compte.
                </span>
              </div>
              <Button size="sm" variant="primary" onClick={handleVerifyEmail} disabled={verifying} className="w-full sm:w-auto">
                {verifying ? 'Vérification...' : 'Vérifier mon e-mail'}
              </Button>
            </div>
          )}

          <Outlet />
        </div>
      </main>

      {/* Mobile & Tablet Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Navigation principale"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-[#0D1526]/95 lg:hidden"
      >
        <div className="mx-auto grid h-16 max-w-xl grid-cols-5 items-center pb-safe">
          {[
            { to: '/app', label: 'Accueil', icon: LayoutDashboard, end: true },
            { to: '/app/academics', label: 'Parcours', icon: FolderKanban, end: false },
            { to: '/app/favorites', label: 'Favoris', icon: Bookmark, end: false },
            { to: '/app/search', label: 'Recherche', icon: Search, end: false },
            { to: '/app/settings', label: 'Réglages', icon: Settings, end: false },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-[44px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-medium transition-colors sm:text-[11px]',
                    isActive ? 'text-accent' : 'text-slate-500 dark:text-slate-400'
                  )
                }
              >
                <Icon className="h-5 w-5 shrink-0" />
                <span className="max-w-full truncate">{tab.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>

      <OfflineBanner pendingCount={pendingSyncCount} />
    </div>
  );
}
