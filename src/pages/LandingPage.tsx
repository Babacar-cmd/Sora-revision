import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'motion/react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  Check,
  FileText,
  FolderKanban,
  Layers,
  Link2,
  Moon,
  NotebookPen,
  PlaySquare,
  ShieldCheck,
  Smartphone,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Button, Modal, PWAInstallButton, SoraLogo } from '../components/ui/primitives';
import type { ApplicationSettings } from '../types/sora';

const HERO_IMG = '/src/assets/images/sora_dashboard_hero_1797088705713.jpg';
const ABOUT_IMG = '/src/assets/images/sora_campus_about_1797088705253.jpg';
const PWA_IMG = '/src/assets/images/sora_pwa_devices_1797088706497.jpg';

const FEATURES = [
  {
    num: '01',
    title: 'Organisation des semestres',
    desc: 'Structure tes années académiques et tes semestres avec périodes précises, archives consultables et vue d’ensemble instantanée.',
    icon: FolderKanban,
    span: 'lg:col-span-2',
  },
  {
    num: '02',
    title: 'Unités d’enseignement (UE)',
    desc: 'Regroupe tes enseignements par code UE, intitulé, coefficients et crédits ECTS pour refléter exactement ta maquette universitaire.',
    icon: Layers,
    span: 'lg:col-span-1',
  },
  {
    num: '03',
    title: 'Gestion des matières',
    desc: 'Personnalise chaque matière avec couleur, icône, enseignant, favoris et statistiques dédiées.',
    icon: BookOpen,
    span: 'lg:col-span-1',
  },
  {
    num: '04',
    title: 'Prise de notes enrichies',
    desc: 'Rédige tes cours et fiches avec titres, listes, tableaux, blocs de code, images, épinglage et sauvegarde automatique hors connexion.',
    icon: NotebookPen,
    span: 'lg:col-span-2',
  },
  {
    num: '05',
    title: 'Stockage documentaire',
    desc: 'Classe tes PDF, présentations, tableurs, supports de TD et archives dans des dossiers dédiés avec aperçu intégré.',
    icon: FileText,
    span: 'lg:col-span-1',
  },
  {
    num: '06',
    title: 'Bibliothèque de vidéos',
    desc: 'Centralise les capsules YouTube, Vimeo ou tes propres vidéos de révision avec lecteur intégré sans quitter la matière.',
    icon: PlaySquare,
    span: 'lg:col-span-1',
  },
  {
    num: '07',
    title: 'Enregistrement de liens',
    desc: 'Sauvegarde tes articles scientifiques, documentations et outils utiles classés par catégorie et retrouvables instantanément.',
    icon: Link2,
    span: 'lg:col-span-1',
  },
  {
    num: '08',
    title: 'Suivi académique & recherche',
    desc: 'Retrouve en une frappe n’importe quel cours, document, note ou UE grâce à la recherche globale et aux favoris.',
    icon: TrendingUp,
    span: 'lg:col-span-3',
  },
];

const ADVANTAGES = [
  'Toutes tes ressources au même endroit, structurées selon ton cursus.',
  'Une organisation adaptée à ta formation, du premier cycle au doctorat.',
  'Un espace personnel sécurisé où tes notes privées restent strictement confidentielles.',
  'Accessible partout, sur ordinateur, tablette et smartphone.',
  'Installation PWA sur ton téléphone et ton ordinateur avec accès hors connexion.',
];

export function LandingPage() {
  const { isAuthenticated, themeMode, applyTheme } = useAuth();
  const [legalModal, setLegalModal] = useState<'terms' | 'privacy' | 'contact' | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const { data: publicConfig } = useQuery({
    queryKey: ['public-config'],
    queryFn: () => apiRequest<{ settings: ApplicationSettings }>('/api/public/config'),
  });

  const isDark =
    themeMode === 'dark' ||
    (themeMode === 'system' && typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <div className="min-h-screen bg-white text-slate-900 dark:bg-[#090F1D] dark:text-slate-100">
      {/* Strict 3-zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#090F1D]/90">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <Link to="/" className="whitespace-nowrap shrink-0">
            <SoraLogo />
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#accueil" className="hover:text-[#0B162C] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Accueil
            </a>
            <a href="#fonctionnalites" className="hover:text-[#0B162C] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Fonctionnalités
            </a>
            <a href="#apropos" className="hover:text-[#0B162C] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              À propos
            </a>
            <Link to="/login" className="hover:text-[#0B162C] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
              Connexion
            </Link>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <Link to={isAuthenticated ? '/app' : '/register'}>
              <Button variant="primary" size="md">
                {isAuthenticated ? 'Mon espace' : 'Commencer gratuitement'}
              </Button>
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section id="accueil" className="relative overflow-hidden border-b border-slate-100 dark:border-slate-800/70">
        <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="grid items-stretch gap-12 lg:grid-cols-12">
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3 }}
              className="flex flex-col justify-center lg:col-span-6"
            >
              <p className="text-xs font-medium tracking-wide text-slate-500 dark:text-slate-400">
                SORA · Plateforme universitaire PWA · Multi-établissements
              </p>

              <h1
                className="mt-4 font-display font-bold tracking-tight text-[#0B162C] dark:text-white"
                style={{ fontSize: 'clamp(2.25rem, 4vw, 3.6rem)', lineHeight: 1.08, textWrap: 'balance' }}
              >
                Tes études méritent une meilleure organisation.
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Avec SORA, rassemble tes cours, tes notes, tes documents, tes vidéos et tes ressources académiques dans un seul espace intelligent.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <Link to={isAuthenticated ? '/app' : '/register'}>
                  <Button variant="primary" size="lg">
                    Créer mon espace gratuitement
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <a href="#fonctionnalites">
                  <Button variant="outline" size="lg">
                    Découvrir SORA
                  </Button>
                </a>
                <PWAInstallButton variant="ghost" size="md" />
              </div>

              <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-slate-100 pt-6 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <span>Années · Semestres · UE · Matières</span>
                <span aria-hidden="true">/</span>
                <span>Éditeur de notes autosauvegardé</span>
                <span aria-hidden="true">/</span>
                <button
                  type="button"
                  onClick={() => applyTheme(isDark ? 'light' : 'dark')}
                  className="inline-flex items-center gap-1.5 font-medium text-slate-700 hover:text-blue-600 dark:text-slate-300 dark:hover:text-blue-400 cursor-pointer"
                >
                  {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  {isDark ? 'Mode clair' : 'Mode sombre'}
                </button>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.06 }}
              className="lg:col-span-6"
            >
              <div className="relative h-full min-h-[320px] overflow-hidden rounded-2xl border border-slate-200 bg-[#0B162C] dark:border-slate-800">
                {!heroImgFailed ? (
                  <img
                    src={HERO_IMG}
                    alt="Aperçu du tableau de bord universitaire SORA sur ordinateur"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full min-h-[360px] flex-col justify-between p-8 text-white">
                    <SoraLogo light />
                    <div>
                      <p className="font-display text-2xl font-bold">Tableau de bord académique SORA</p>
                      <p className="mt-2 text-sm text-slate-300">Semestres, UE, matières, notes et documents réunis.</p>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </div>

          {/* Full-width academic architecture proof strip below hero split */}
          <div className="mt-14 grid gap-6 border-t border-slate-100 pt-10 sm:grid-cols-2 lg:grid-cols-4 dark:border-slate-800">
            <div>
              <p className="font-mono text-2xl font-semibold tabular-nums text-[#0B162C] dark:text-white">4 niveaux</p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Hiérarchie Année, Semestre, UE et Matière fidèle au système LMD.</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold tabular-nums text-[#0B162C] dark:text-white">5 espaces</p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Vue d’ensemble, notes enrichies, documents, vidéos et liens par matière.</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold tabular-nums text-[#0B162C] dark:text-white">Hors ligne</p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Cache PWA et synchronisation différée sécurisée au retour du réseau.</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold tabular-nums text-[#0B162C] dark:text-white">Privé</p>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">Cloisonnement strict par étudiant : tes notes restent exclusivement les tiennes.</p>
            </div>
          </div>
        </div>
      </section>

      {/* Section Fonctionnalités — Asymmetric Bento Grid */}
      <section id="fonctionnalites" className="bg-[#F6F8FC] py-20 dark:bg-[#0C1425]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-medium text-accent">Fonctionnalités académiques</p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0B162C] dark:text-white sm:text-4xl" style={{ textWrap: 'balance' }}>
              Un véritable environnement de travail pensé pour la vie universitaire.
            </h2>
            <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
              SORA remplace les dossiers éparpillés, les onglets perdus et les notes dispersées par une architecture académique claire.
            </p>
          </div>

          <div className="mt-12 grid gap-5 lg:grid-cols-3">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <div
                  key={feat.num}
                  className={`rounded-2xl border border-slate-200/90 bg-white p-6 transition-colors hover:border-blue-300 dark:border-slate-800 dark:bg-[#0D1526] dark:hover:border-blue-700/70 ${feat.span}`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-medium text-slate-400">{feat.num}.</span>
                    <Icon className="h-5 w-5 text-accent" />
                  </div>
                  <h3 className="mt-4 font-display text-lg font-semibold text-[#0B162C] dark:text-white">
                    {feat.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                    {feat.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section Avantages & PWA */}
      <section id="avantages" className="py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-900">
                <img
                  src={PWA_IMG}
                  alt="SORA installé sur smartphone et tablette"
                  referrerPolicy="no-referrer"
                  className="aspect-video w-full object-cover"
                />
              </div>
            </div>

            <div className="lg:col-span-6">
              <p className="text-xs font-medium text-accent">Pourquoi choisir SORA</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0B162C] dark:text-white" style={{ textWrap: 'balance' }}>
                Un compagnon numérique installable sur téléphone et ordinateur.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Conçue comme une application web progressive complète, SORA s’ouvre dans sa propre fenêtre et te suit en amphithéâtre, à la bibliothèque ou dans les transports.
              </p>

              <ul className="mt-6 space-y-3.5">
                {ADVANTAGES.map((adv) => (
                  <li key={adv} className="flex items-start gap-3 text-sm text-slate-700 dark:text-slate-200">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    <span>{adv}</span>
                  </li>
                ))}
              </ul>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link to="/register">
                  <Button variant="navy" size="md">
                    Ouvrir mon espace étudiant
                  </Button>
                </Link>
                <PWAInstallButton variant="outline" size="md" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section À propos & Hiérarchie */}
      <section id="apropos" className="border-t border-slate-100 bg-[#F6F8FC] py-20 dark:border-slate-800 dark:bg-[#0C1425]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-12 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <p className="text-xs font-medium text-accent">À propos de SORA</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#0B162C] dark:text-white" style={{ textWrap: 'balance' }}>
                Pensée pour tous les établissements et toutes les filières.
              </h2>
              <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-300">
                Médecine, informatique, droit, économie, ingénierie ou lettres : SORA s’adapte à ta structure universitaire sans imposer de modèle rigide. Chaque matière devient un poste de travail autonome.
              </p>

              <div className="mt-6 rounded-xl border border-slate-200 bg-white p-5 font-mono text-xs leading-7 text-slate-700 dark:border-slate-800 dark:bg-[#0D1526] dark:text-slate-300">
                <div className="font-semibold text-[#0B162C] dark:text-white">Année académique (ex. 2026-2027)</div>
                <div className="pl-4">└── Semestre (Semestre 1, Semestre 2...)</div>
                <div className="pl-8">└── Unité d’enseignement (UE Fondamentale, UE Informatique...)</div>
                <div className="pl-12 font-semibold text-accent">└── Matière → Notes · Documents · Vidéos · Liens</div>
              </div>

              <div className="mt-6 flex items-center gap-6 text-xs text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  Confidentialité étudiante garantie
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Smartphone className="h-4 w-4 text-accent" />
                  Android, iOS & Desktop
                </span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1526]">
                <img
                  src={ABOUT_IMG}
                  alt="Bibliothèque universitaire contemporaine"
                  referrerPolicy="no-referrer"
                  className="aspect-[4/3] w-full object-cover"
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Final Call-to-Action */}
      <section className="bg-[#0B162C] py-20 text-white">
        <div className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
          <p className="text-xs font-medium text-blue-300">SORA — Organise tes études, construis ta réussite.</p>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl" style={{ textWrap: 'balance' }}>
            Prêt à reprendre le contrôle de ton semestre ?
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-base text-slate-300">
            Crée ton espace personnel en moins d’une minute et commence à rassembler tes cours, notes, documents et vidéos.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
            <Link to="/register">
              <Button variant="primary" size="lg">
                Créer mon espace gratuitement
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
            <Link to="/login">
              <Button variant="outline" size="lg" className="border-slate-600 bg-transparent text-white hover:bg-white/10">
                Se connecter
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-white py-12 text-sm text-slate-600 dark:border-slate-800 dark:bg-[#090F1D] dark:text-slate-400">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 md:grid-cols-4">
            <div className="md:col-span-1">
              <SoraLogo />
              <p className="mt-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                {publicConfig?.settings?.slogan || 'Organise tes études, construis ta réussite.'}
              </p>
            </div>

            <div>
              <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-white">Plateforme</h4>
              <ul className="mt-3 space-y-2 text-xs">
                <li><a href="#accueil" className="hover:text-slate-900 dark:hover:text-white">Accueil</a></li>
                <li><a href="#fonctionnalites" className="hover:text-slate-900 dark:hover:text-white">Fonctionnalités</a></li>
                <li><a href="#avantages" className="hover:text-slate-900 dark:hover:text-white">Application PWA</a></li>
                <li><a href="#apropos" className="hover:text-slate-900 dark:hover:text-white">À propos</a></li>
              </ul>
            </div>

            <div>
              <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-white">Légal & Confidentialité</h4>
              <ul className="mt-3 space-y-2 text-xs">
                <li>
                  <button type="button" onClick={() => setLegalModal('terms')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
                    Conditions d’utilisation
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setLegalModal('privacy')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
                    Politique de confidentialité
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => setLegalModal('contact')} className="hover:text-slate-900 dark:hover:text-white cursor-pointer">
                    Contact & Support
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="font-display text-xs font-semibold text-slate-900 dark:text-white">Réseaux & Accès</h4>
              <ul className="mt-3 space-y-2 text-xs">
                <li><Link to="/login" className="hover:text-slate-900 dark:hover:text-white">Connexion étudiant</Link></li>
                <li><Link to="/register" className="hover:text-slate-900 dark:hover:text-white">Créer un compte</Link></li>
                <li><a href="https://github.com" target="_blank" rel="noopener noreferrer" className="hover:text-slate-900 dark:hover:text-white">GitHub</a></li>
                <li><a href="https://linkedin.com" target="_blank" rel="noopener noreferrer" className="hover:text-slate-900 dark:hover:text-white">LinkedIn</a></li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-6 text-xs text-slate-400 dark:border-slate-800">
            <span>© {new Date().getFullYear()} SORA. Tous droits réservés.</span>
            <span>Plateforme universitaire progressive (PWA)</span>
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
              'Chaque étudiant est pleinement responsable et propriétaire de ses notes, documents, vidéos et liens enregistrés sur SORA.'}
          </p>
        )}
        {legalModal === 'privacy' && (
          <div className="space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            <p>
              SORA applique un cloisonnement strict par utilisateur. Vos notes privées, dossiers et documents téléversés ne sont accessibles qu’à votre compte authentifié.
            </p>
            <p>
              Les administrateurs disposent uniquement de statistiques agrégées et d’outils de supervision techniques sans lecture automatique des contenus académiques personnels.
            </p>
          </div>
        )}
        {legalModal === 'contact' && (
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
            <p>Pour toute demande institutionnelle ou assistance technique :</p>
            <p className="font-mono text-xs text-slate-900 dark:text-white">support@sora-campus.edu</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
