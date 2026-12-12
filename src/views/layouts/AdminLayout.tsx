import React from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  GraduationCap,
  HardDrive,
  LogOut,
  Settings,
  Users,
  Wallet,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest } from '../../models/apiClient';
import { useAuth } from '../../controllers/AuthController';
import { cn } from '../../lib/utils';
import { SoraLogo } from '../components/ui/primitives';

const ADMIN_NAV = [
  { to: '/admin', label: 'Vue globale', icon: BarChart3, end: true },
  { to: '/admin/payments', label: 'Paiements', icon: Wallet, end: false },
  { to: '/admin/users', label: 'Utilisateurs & Rôles', icon: Users, end: false },
  { to: '/admin/academics', label: 'Supervision académique', icon: GraduationCap, end: false },
  { to: '/admin/storage', label: 'Stockage & Fichiers', icon: HardDrive, end: false },
  { to: '/admin/settings', label: 'Paramètres', icon: Settings, end: false },
  { to: '/admin/logs', label: 'Journal d’activité', icon: Activity, end: false },
];

export function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const { data: overviewData } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => apiRequest<{ summary: Record<string, number> }>('/api/admin/overview'),
    refetchInterval: 30000,
  });
  const pendingPayments = overviewData?.summary?.pending_payments ?? 0;

  const handleLogout = async () => {
    await logout();
    toast.success('Déconnexion administrateur effectuée.');
    navigate('/');
  };

  return (
    <div className="min-h-dvh bg-[#F4F6FA] text-slate-900 dark:bg-[#070C17] dark:text-slate-100">
      {/* Visually Distinct Deep Midnight Navy Admin Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-[#0B162C] text-slate-200 lg:flex">
        <div className="flex h-16 items-center justify-between border-b border-slate-800 px-5">
          <Link to="/admin">
            <SoraLogo light />
          </Link>
          <span className="font-mono text-[11px] text-blue-300">Admin</span>
        </div>

        <div className="border-b border-slate-800 px-5 py-4">
          <p className="text-xs font-semibold text-white">
            {user?.firstName} {user?.lastName}
          </p>
          <p className="truncate text-[11px] text-slate-400">{user?.email}</p>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-4">
          {ADMIN_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                    isActive ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  )
                }
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.to === '/admin/payments' && pendingPayments > 0 && (
                  <span className="font-mono text-xs font-semibold tabular-nums text-amber-300">
                    {pendingPayments}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="space-y-2 border-t border-slate-800 p-4">
          <Link
            to="/app"
            className="flex items-center gap-2.5 rounded-lg border border-slate-700 bg-slate-900/60 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4 text-blue-400" />
            Mon espace étudiant
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 hover:bg-white/5 hover:text-red-300 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Déconnexion
          </button>
        </div>
      </aside>

      {/* Mobile & Tablet Admin Header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 bg-[#0B162C] px-3.5 text-white sm:px-5 lg:hidden">
        <div className="flex items-center gap-2">
          <SoraLogo light size="sm" />
          <span className="font-mono text-[10px] text-blue-300">Admin</span>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/app"
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/70 px-2.5 text-xs font-medium text-blue-200 hover:bg-slate-800 whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Espace étudiant</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Déconnexion"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-red-300 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>
      <nav
        aria-label="Navigation administrateur"
        className="sticky top-14 z-20 flex gap-1.5 overflow-x-auto border-b border-slate-200 bg-white/95 px-3.5 py-2 backdrop-blur-md no-scrollbar dark:border-slate-800 dark:bg-[#0D1526]/95 sm:px-5 lg:hidden"
      >
        {ADMIN_NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                'inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors',
                isActive ? 'bg-[#0B162C] text-white dark:bg-blue-600' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              )
            }
          >
            <span>{item.label}</span>
            {item.to === '/admin/payments' && pendingPayments > 0 && (
              <span className="font-mono text-[11px] font-semibold tabular-nums text-amber-500">
                ({pendingPayments})
              </span>
            )}
          </NavLink>
        ))}
      </nav>

      <main className="min-w-0 lg:pl-64">
        <div className="mx-auto w-full max-w-6xl px-3.5 py-5 sm:px-6 sm:py-6 lg:px-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
