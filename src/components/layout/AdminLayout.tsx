import React from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  GraduationCap,
  HardDrive,
  LogOut,
  Settings,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '../../context/AuthContext';
import { cn } from '../../lib/utils';
import { SoraLogo } from '../ui/primitives';

const ADMIN_NAV = [
  { to: '/admin', label: 'Vue globale', icon: BarChart3, end: true },
  { to: '/admin/users', label: 'Utilisateurs & Rôles', icon: Users, end: false },
  { to: '/admin/academics', label: 'Supervision académique', icon: GraduationCap, end: false },
  { to: '/admin/storage', label: 'Stockage & Fichiers', icon: HardDrive, end: false },
  { to: '/admin/settings', label: 'Paramètres', icon: Settings, end: false },
  { to: '/admin/logs', label: 'Journal d’activité', icon: Activity, end: false },
];

export function AdminLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    toast.success('Déconnexion administrateur effectuée.');
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-slate-900 dark:bg-[#070C17] dark:text-slate-100">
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
                    'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                    isActive ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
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

      {/* Mobile Admin Header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-[#0B162C] px-4 text-white lg:hidden">
        <SoraLogo light />
        <Link to="/app" className="text-xs font-medium text-blue-300 hover:underline">
          Espace étudiant
        </Link>
      </header>
      <div className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-[#0D1526] lg:hidden">
        {ADMIN_NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                'rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0',
                isActive ? 'bg-[#0B162C] text-white' : 'text-slate-600 dark:text-slate-300'
              )
            }
          >
            {item.label}
          </NavLink>
        ))}
      </div>

      <main className="lg:pl-64">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
