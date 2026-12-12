import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { registerSW } from 'virtual:pwa-register';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LandingPage } from './pages/LandingPage';
import { ForgotPasswordPage, LoginPage, RegisterPage, SetupSpacePage } from './pages/AuthPages';
import { StudentLayout } from './components/layout/StudentLayout';
import { StudentDashboardPage } from './pages/StudentDashboardPage';
import { AcademicsPage } from './pages/AcademicsPage';
import { SubjectWorkspacePage } from './pages/SubjectWorkspacePage';
import {
  FavoritesPage,
  GlobalSearchPage,
  NotificationsPage,
  StudentSettingsPage,
} from './pages/FavoritesSearchNotificationsPages';
import { AdminLayout } from './components/layout/AdminLayout';
import {
  AdminAcademicsPage,
  AdminLogsPage,
  AdminOverviewPage,
  AdminSettingsPage,
  AdminStoragePage,
  AdminUsersPage,
} from './pages/AdminPages';

// Register PWA Service Worker with auto-update
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({ immediate: true });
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

function RequireAccountForSpace({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, profile } = useAuth();
  if (!isAuthenticated) {
    return <Navigate to="/register" state={{ requireAccountFirst: true }} replace />;
  }
  if (profile) {
    return <Navigate to="/app" replace />;
  }
  return <>{children}</>;
}

function RequireStudent({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, profile } = useAuth();
  if (!isAuthenticated) return <Navigate to="/login" replace />;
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
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public routes */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route
              path="/setup-space"
              element={
                <RequireAccountForSpace>
                  <SetupSpacePage />
                </RequireAccountForSpace>
              }
            />

            {/* Student personal workspace (accessible to both students and admins) */}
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
              <Route path="subjects/:id" element={<SubjectWorkspacePage />} />
              <Route path="favorites" element={<FavoritesPage />} />
              <Route path="search" element={<GlobalSearchPage />} />
              <Route path="notifications" element={<NotificationsPage />} />
              <Route path="settings" element={<StudentSettingsPage />} />
            </Route>

            {/* Visually separated Administrator Console */}
            <Route
              path="/admin"
              element={
                <RequireAdmin>
                  <AdminLayout />
                </RequireAdmin>
              }
            >
              <Route index element={<AdminOverviewPage />} />
              <Route path="users" element={<AdminUsersPage />} />
              <Route path="academics" element={<AdminAcademicsPage />} />
              <Route path="storage" element={<AdminStoragePage />} />
              <Route path="settings" element={<AdminSettingsPage />} />
              <Route path="logs" element={<AdminLogsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
        <Toaster position="top-right" richColors closeButton />
      </AuthProvider>
    </QueryClientProvider>
  );
}
