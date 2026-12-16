import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { registerSW } from 'virtual:pwa-register';
import { AuthProvider, useAuth } from './controllers/AuthController';
import { apiRequest } from './models/apiClient';
import { LandingPage } from './views/LandingView';
import { ForgotPasswordPage, InstallAdminPage, LoginPage, RegisterPage, SetupSpacePage } from './views/AuthViews';
import { PaymentActivationPage } from './views/PaymentActivationView';
import { StudentLayout } from './views/layouts/StudentLayout';
import { StudentDashboardPage } from './views/StudentDashboardView';
import { AcademicsPage } from './views/AcademicsView';
import { NotesLibraryPage } from './views/NotesLibraryView';
import { SubjectWorkspacePage } from './views/SubjectWorkspaceView';
import {
  FavoritesPage,
  GlobalSearchPage,
  NotificationsPage,
  StudentSettingsPage,
} from './views/FavoritesSearchNotificationsViews';
import { AdminLayout } from './views/layouts/AdminLayout';
import {
  AdminAcademicsPage,
  AdminLogsPage,
  AdminOverviewPage,
  AdminPaymentsPage,
  AdminSettingsPage,
  AdminStoragePage,
  AdminUsersPage,
} from './views/AdminViews';
import { ErrorBoundary } from './views/components/ErrorBoundary';
import { Button, SoraLogo } from './views/components/ui/primitives';

// Register PWA Service Worker in production only; clear any stale dev SW caches automatically
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    let reloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    });
    registerSW({ immediate: true });
  } else {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      for (const reg of regs) {
        void reg.unregister();
      }
    });
    if ('caches' in window) {
      caches.keys().then((keys) => {
        for (const key of keys) {
          void caches.delete(key);
        }
      });
    }
  }
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 20_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function AdminBootstrapGate({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const { authReady, isAuthenticated, user, profile } = useAuth();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-config'],
    queryFn: () =>
      apiRequest<{
        hasAdminAccount: boolean;
        requiresAdminSetup?: boolean;
        adminBootstrapAvailable: boolean;
        adminPasscodeConfigured: boolean;
      }>('/api/public/config'),
    staleTime: 0,
    retry: 2,
    retryDelay: 600,
  });

  if (!authReady || isLoading) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#F6F8FC] px-4 dark:bg-[#090F1D]">
        <SoraLogo size="lg" />
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Connexion au cloud SORA en cours...
        </p>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#F6F8FC] px-4 text-center dark:bg-[#090F1D]">
        <SoraLogo size="lg" />
        <p className="max-w-sm text-sm text-slate-600 dark:text-slate-300">
          Impossible de joindre le serveur SORA pour le moment. Vérifiez votre connexion puis réessayez.
        </p>
        <Button variant="primary" size="md" onClick={() => void refetch()}>
          Réessayer
        </Button>
      </div>
    );
  }

  const requiresAdminSetup = data.requiresAdminSetup ?? !data.hasAdminAccount;

  if (requiresAdminSetup && location.pathname !== '/install-admin') {
    return <Navigate to="/install-admin" replace />;
  }

  if (!requiresAdminSetup && location.pathname === '/install-admin') {
    if (isAuthenticated) {
      if (user?.roleSlug === 'admin') return <Navigate to="/admin" replace />;
      if (!user?.hasPaidAccess) return <Navigate to="/activation" replace />;
      return <Navigate to={profile ? '/app' : '/setup-space'} replace />;
    }
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

function RequirePaymentGate({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user, profile } = useAuth();
  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }
  if (user?.hasPaidAccess) {
    return <Navigate to={profile ? '/app' : '/setup-space'} replace />;
  }
  return <>{children}</>;
}

function RequireAccountForSpace({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user, profile } = useAuth();
  if (!isAuthenticated) {
    return <Navigate to="/register" state={{ requireAccountFirst: true }} replace />;
  }
  if (!user?.hasPaidAccess) {
    return <Navigate to="/activation" replace />;
  }
  if (profile) {
    return <Navigate to="/app" replace />;
  }
  return <>{children}</>;
}

function RequireStudent({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user, profile } = useAuth();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (!user?.hasPaidAccess) return <Navigate to="/activation" replace />;
  if (!profile) return <Navigate to="/setup-space" replace />;
  return <>{children}</>;
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, user } = useAuth();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (user?.roleSlug !== 'admin') return <Navigate to="/app" replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <AdminBootstrapGate>
              <Routes>
                <Route path="/install-admin" element={<InstallAdminPage />} />
                <Route path="/admin-setup" element={<Navigate to="/install-admin" replace />} />

                <Route path="/" element={<LandingPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route
                  path="/activation"
                  element={
                    <RequirePaymentGate>
                      <PaymentActivationPage />
                    </RequirePaymentGate>
                  }
                />
                <Route
                  path="/setup-space"
                  element={
                    <RequireAccountForSpace>
                      <SetupSpacePage />
                    </RequireAccountForSpace>
                  }
                />

                <Route
                  path="/app"
                  element={
                    <RequireStudent>
                      <StudentLayout />
                    </RequireStudent>
                  }
                >
                  <Route index element={<StudentDashboardPage />} />
                  <Route path="academics" element={<AcademicsPage />} />
                  <Route path="notes" element={<NotesLibraryPage />} />
                  <Route path="subjects/:id" element={<SubjectWorkspacePage />} />
                  <Route path="favorites" element={<FavoritesPage />} />
                  <Route path="search" element={<GlobalSearchPage />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                  <Route path="settings" element={<StudentSettingsPage />} />
                </Route>

                <Route
                  path="/admin"
                  element={
                    <RequireAdmin>
                      <AdminLayout />
                    </RequireAdmin>
                  }
                >
                  <Route index element={<AdminOverviewPage />} />
                  <Route path="payments" element={<AdminPaymentsPage />} />
                  <Route path="users" element={<AdminUsersPage />} />
                  <Route path="academics" element={<AdminAcademicsPage />} />
                  <Route path="storage" element={<AdminStoragePage />} />
                  <Route path="settings" element={<AdminSettingsPage />} />
                  <Route path="logs" element={<AdminLogsPage />} />
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </AdminBootstrapGate>
          </BrowserRouter>
          <Toaster position="top-right" richColors closeButton />
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
