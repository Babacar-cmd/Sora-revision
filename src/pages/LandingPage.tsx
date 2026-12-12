import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  FileText,
  FolderKanban,
  Moon,
  NotebookPen,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Button, Modal, PWAInstallButton, SoraLogo } from '../components/ui/primitives';
import { SoraPortraitShowcase } from '../components/landing/SoraPortraitShowcase';
import type { ApplicationSettings } from '../types/sora';

const ESSENTIALS = [
  {
    num: '01',
    title: 'Parcours structuré',
    desc: 'Organise tes années, semestres, UE et matières clairement.',
    icon: FolderKanban,
  },
  {
    num: '02',
    title: 'Notes enrichies',
    desc: 'Rédige tes cours avec sauvegarde automatique et accès hors ligne.',
    icon: NotebookPen,
  },
  {
    num: '03',
    title: 'Documents & médias',
    desc: 'Centralise tes PDF, fichiers, vidéos et liens utiles par matière.',
    icon: FileText,
  },
  {
    num: '04',
    title: 'Privé & installable',
    desc: 'Espace personnel sécurisé, installable en PWA sur mobile et ordinateur.',
    icon: ShieldCheck,
  },
];

export function LandingPage() {
  const { isAuthenticated, profile, themeMode, applyTheme } = useAuth();
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | 'contact' | null>(null);
  const primaryDestination = !isAuthenticated ? '/register' : profile ? '/app' : '/setup-space';

  const { data: publicConfig } = useQuery({
    queryKey: ['public-config'],
    queryFn: () => apiRequest<{ settings: ApplicationSettings }>('/api/public/config'),
  });

  const isDark =
    themeMode === 'dark' ||
    (themeMode === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-[#090F1D] dark:text-slate-100">
      {/* Clean 3-zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-100 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#090F1D]/90">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="whitespace-nowrap shrink-0">
            <SoraLogo size="lg" />
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#accueil" className="hover:text-[#0B162C] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Accueil
            </a>
            <a href="#fonctionnalites" className="hover:text-[#0B162C] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Fonctionnalités
            </a>
            <Link to="/login" className="hover:text-[#0B162C] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Connexion
            </Link>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link to={primaryDestination}>
              <Button variant="primary" size="md">
                {!isAuthenticated ? 'Créer un compte' : profile ? 'Mon espace' : 'Créer mon espace'}
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Airy Hero Section with Animated Sora Portrait */}
      <section id="accueil" className="relative overflow-hidden">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:px-8 lg:py-20">
          <div className="grid items-center gap-10 lg:grid-cols-12">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="lg:col-span-6"
            >
              <h1
                className="font-display font-bold tracking-tight text-[#0B162C] dark:text-white"
                style={{ fontSize: 'clamp(2.35rem, 4.2vw, 3.6rem)', lineHeight: 1.08, textWrap: 'balance' }}
              >
                Tes études méritent une meilleure organisation.
              </h1>

              <p className="mt-5 max-w-lg text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Avec SORA, rassemble tes cours, tes notes, tes documents, tes vidéos et tes liens dans un seul espace intelligent.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link to={primaryDestination}>
                  <Button variant="primary" size="lg">
                    {!isAuthenticated
                      ? 'Créer un compte gratuitement'
                      : profile
                        ? 'Accéder à mon espace'
                        : 'Créer mon espace'}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                {!isAuthenticated && (
                  <Link to="/login">
                    <Button variant="outline" size="lg">
                      Connexion
                    </Button>
                  </Link>
                )}
                <PWAInstallButton variant="ghost" size="md" />
              </div>

              <div className="mt-8 flex items-center gap-4 text-xs text-slate-400">
                <span>SORA — Organise tes études, construis ta réussite.</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => applyTheme(isDark ? 'light' : 'dark')}
                  className="inline-flex items-center gap-1.5 font-medium text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400 cursor-pointer"
                >
                  {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  {isDark ? 'Clair' : 'Sombre'}
                </button>
              </div>
            </motion.div>

            <div className="flex items-center justify-center lg:col-span-6">
              <SoraPortraitShowcase />
            </div>
          </div>
        </div>
      </section>

      {/* Essential Features — 4 Clean Pillars */}
      <section
        id="fonctionnalites"
        className="border-t border-slate-100 bg-[#F6F8FC] py-16 dark:border-slate-800/70 dark:bg-[#0C1425]"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0B162C] dark:text-white sm:text-3xl">
            L’essentiel pour réussir ton année
          </h2>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {ESSENTIALS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.num}
                  className="rounded-2xl border border-slate-200/80 bg-white p-5 transition-colors hover:border-blue-300 dark:border-slate-800 dark:bg-[#0D1526] dark:hover:border-blue-700/70"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs text-slate-400">{item.num}.</span>
                    <Icon className="h-4 w-4 text-accent" />
                  </div>
                  <h3 className="mt-3.5 font-display text-base font-semibold text-[#0B162C] dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Compact Closing CTA */}
      <section className="py-16">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 px-4 text-center sm:flex-row sm:px-6 sm:text-left lg:px-8">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight text-[#0B162C] dark:text-white">
              Prêt à organiser tes cours avec SORA ?
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Crée d’abord ton compte gratuit, puis configure ton espace académique en moins d’une minute.
            </p>
          </div>
          <Link to={primaryDestination} className="shrink-0">
            <Button variant="navy" size="lg">
              {!isAuthenticated ? 'Créer mon compte' : profile ? 'Accéder à mon espace' : 'Créer mon espace'}
              <ArrowRight className="h-4 w-4" />
            </Button>
          </Link>
        </div>
      </section>

      {/* Quiet Minimal Footer */}
      <footer className="border-t border-slate-100 py-8 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <SoraLogo size="sm" />
            <span>© {new Date().getFullYear()}</span>
          </div>

          <div className="flex flex-wrap items-center gap-5">
            <button type="button" onClick={() => setLegalModal('terms')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
              Conditions
            </button>
            <button type="button" onClick={() => setLegalModal('privacy')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
              Confidentialité
            </button>
            <button type="button" onClick={() => setLegalModal('contact')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
              Contact
            </button>
          </div>
        </div>
      </footer>

      <Modal
        open={legalModal !== null}
        onClose={() => setLegalModal(null)}
        title={
          legalModal === 'terms'
            ? 'Conditions d’utilisation'
            : legalModal === 'privacy'
              ? 'Politique de confidentialité'
              : 'Contact SORA'
        }
      >
        {legalModal === 'terms' && (
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300 whitespace-pre-line">
            {publicConfig?.settings?.terms_of_service ||
              'Chaque étudiant reste propriétaire exclusif de ses notes, documents, vidéos et liens enregistrés sur SORA.'}
          </p>
        )}
        {legalModal === 'privacy' && (
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Vos notes privées, dossiers et documents sont strictement cloisonnés par utilisateur et ne sont accessibles qu’à votre compte authentifié.
          </p>
        )}
        {legalModal === 'contact' && (
          <p className="font-mono text-xs text-slate-800 dark:text-slate-200">support@sora-campus.edu</p>
        )}
      </Modal>
    </div>
  );
}
