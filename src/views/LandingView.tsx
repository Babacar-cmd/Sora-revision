import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  FileText,
  FolderKanban,
  Mail,
  Moon,
  NotebookPen,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { apiRequest } from '../models/apiClient';
import { useAuth } from '../controllers/AuthController';
import { Button, Modal, PWAInstallButton, SoraLogo } from './components/ui/primitives';
import { SoraPortraitShowcase } from './components/landing/SoraPortraitShowcase';
import { SenegalExcellenceShowcase } from './components/landing/SenegalExcellenceShowcase';
import type { ApplicationSettings } from '../models/sora';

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
  const { isAuthenticated, user, profile, themeMode, applyTheme } = useAuth();
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | 'contact' | null>(null);
  const { data: publicConfig } = useQuery({
    queryKey: ['public-config'],
    queryFn: () => apiRequest<{ settings: ApplicationSettings; hasAdminAccount: boolean }>('/api/public/config'),
  });

  const primaryDestination = !isAuthenticated
    ? publicConfig?.hasAdminAccount === false
      ? '/install-admin'
      : '/register'
    : !user?.hasPaidAccess
      ? '/activation'
      : profile
        ? '/app'
        : '/setup-space';

  const isDark =
    themeMode === 'dark' ||
    (themeMode === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <div className="min-h-dvh bg-white text-slate-900 dark:bg-[#090F1D] dark:text-slate-100">
      {/* Clean 3-zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-100 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#090F1D]/90">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:gap-8 sm:px-6 lg:px-8">
          <Link to="/" className="whitespace-nowrap shrink-0">
            <span className="sm:hidden">
              <SoraLogo size="md" />
            </span>
            <span className="hidden sm:inline-flex">
              <SoraLogo size="lg" />
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#accueil" className="hover:text-[#0B162C] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Accueil
            </a>
            <a href="#fonctionnalites" className="hover:text-[#0B162C] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Fonctionnalités
            </a>
          </nav>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {isAuthenticated ? (
              <Link to={primaryDestination}>
                <Button variant="primary" size="sm" className="sm:h-10 sm:px-4 sm:text-sm">
                  {!user?.hasPaidAccess ? 'Activer mon accès' : profile ? 'Mon espace' : 'Créer mon espace'}
                </Button>
              </Link>
            ) : (
              <Link to="/login">
                <Button variant="outline" size="sm" className="sm:h-10 sm:px-4 sm:text-sm">
                  Connexion
                </Button>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Airy Hero Section with Senegalese Excellence Crown & Animated Sora Portrait */}
      <section id="accueil" className="relative overflow-x-clip">
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12 lg:px-8 lg:py-14">
          <div className="grid items-center gap-8 sm:gap-10 lg:grid-cols-12">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
              className="min-w-0 lg:col-span-6"
            >
              <h1
                className="font-display font-bold tracking-tight text-[#0B162C] dark:text-white"
                style={{ fontSize: 'clamp(1.85rem, 4.4vw, 3.55rem)', lineHeight: 1.09, textWrap: 'balance' }}
              >
                Tes études méritent une meilleure organisation.
              </h1>

              <p className="mt-4 max-w-lg text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:mt-5 sm:text-base">
                Avec SORA, rassemble tes cours, tes notes, tes documents, tes vidéos et tes liens dans un seul espace intelligent.
              </p>

              <div className="mt-6 flex flex-col gap-2.5 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                <Link to={primaryDestination} className="w-full sm:w-auto">
                  <Button variant="primary" size="lg" className="w-full sm:w-auto">
                    {!isAuthenticated
                      ? publicConfig?.hasAdminAccount === false
                        ? 'Installer SORA en tant qu’administrateur'
                        : 'Créer un compte gratuitement'
                      : !user?.hasPaidAccess
                        ? 'Activer mon accès (15 000 FCFA)'
                        : profile
                          ? 'Accéder à mon espace'
                          : 'Créer mon espace'}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                {!isAuthenticated && (
                  <Link to="/login" className="w-full sm:w-auto">
                    <Button variant="outline" size="lg" className="w-full sm:w-auto">
                      Connexion
                    </Button>
                  </Link>
                )}
                <PWAInstallButton variant="ghost" size="md" className="w-full sm:w-auto" />
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-slate-400 sm:mt-8 sm:gap-x-4">
                <span>SORA — Organise tes études, construis ta réussite.</span>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <button
                  type="button"
                  onClick={() => applyTheme(isDark ? 'light' : 'dark')}
                  className="inline-flex min-h-[36px] items-center gap-1.5 font-medium text-slate-600 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400 cursor-pointer"
                >
                  {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  {isDark ? 'Clair' : 'Sombre'}
                </button>
              </div>
            </motion.div>

            <div className="flex min-w-0 flex-col items-center justify-center gap-4 lg:col-span-6">
              <SenegalExcellenceShowcase />
              <SoraPortraitShowcase />
            </div>
          </div>
        </div>
      </section>

      {/* Essential Features — 4 Clean Pillars */}
      <section
        id="fonctionnalites"
        className="border-t border-slate-100 bg-[#F6F8FC] py-12 dark:border-slate-800/70 dark:bg-[#0C1425] sm:py-16"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <h2 className="font-display text-xl font-bold tracking-tight text-[#0B162C] dark:text-white sm:text-2xl lg:text-3xl">
            L’essentiel pour réussir ton année
          </h2>

          <div className="mt-6 grid grid-cols-1 gap-4 sm:mt-8 sm:grid-cols-2 lg:grid-cols-4">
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

      {/* Quiet Minimal Footer */}
      <footer className="border-t border-slate-100 py-7 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400 sm:py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <SoraLogo size="sm" />
            <span>© {new Date().getFullYear()}</span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <button type="button" onClick={() => setLegalModal('terms')} className="min-h-[36px] px-1 hover:text-slate-900 dark:hover:text-white cursor-pointer">
              Conditions
            </button>
            <button type="button" onClick={() => setLegalModal('privacy')} className="min-h-[36px] px-1 hover:text-slate-900 dark:hover:text-white cursor-pointer">
              Confidentialité
            </button>
            <button type="button" onClick={() => setLegalModal('contact')} className="min-h-[36px] px-1 hover:text-slate-900 dark:hover:text-white cursor-pointer">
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
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
            <p>Pour toute question, suggestion ou assistance concernant SORA, contactez-nous par e-mail :</p>
            <a
              href="mailto:babacarousseynou.mbow@gmail.com"
              className="inline-flex items-center gap-2 rounded-xl border border-blue-200/80 bg-blue-50/70 px-3.5 py-2 font-mono text-xs font-medium text-blue-700 underline-offset-4 transition-colors hover:border-blue-400 hover:bg-blue-100/80 hover:underline dark:border-blue-800/70 dark:bg-blue-950/50 dark:text-sky-300 dark:hover:border-blue-600 dark:hover:bg-blue-900/60"
            >
              <Mail className="h-4 w-4 shrink-0" />
              babacarousseynou.mbow@gmail.com
            </a>
          </div>
        )}
      </Modal>
    </div>
  );
}
