import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { ArrowLeft, Check, Copy, ExternalLink, KeyRound, LogOut, Shield, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import firebaseConfig from '../../firebase-applet-config.json';
import { apiRequest, ApiError } from '../models/apiClient';
import { installAdminWithGoogle, signInOrRegisterStudentWithGoogle } from '../models/firebaseHelpers';
import { useAuth } from '../controllers/AuthController';
import type { AcademicProfile, AuthUser } from '../models/sora';
import { Button, FieldLabel, Input, Select, SoraLogo } from './components/ui/primitives';

const STUDY_LEVELS = [
  'Licence 1 (L1)',
  'Licence 2 (L2)',
  'Licence 3 (L3)',
  'Master 1 (M1)',
  'Master 2 (M2)',
  'Doctorat',
  'Cycle Ingénieur',
  'BTS / DUT / BUT',
  'Classe Préparatoire',
  'Médecine / Pharmacie',
  'Autre formation supérieure',
];

function GoogleIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.65Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3c-1.07.72-2.44 1.14-4.08 1.14-3.14 0-5.8-2.12-6.75-4.97H1.25v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.25 14.26A7.2 7.2 0 0 1 4.88 12c0-.79.14-1.56.37-2.26V6.64H1.25A12 12 0 0 0 0 12c0 1.94.46 3.77 1.25 5.36l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.35.61 4.6 1.8l3.45-3.45C17.95 1.19 15.23 0 12 0 7.31 0 3.25 2.69 1.25 6.64l4 3.1C6.2 6.89 8.86 4.77 12 4.77Z"
      />
    </svg>
  );
}

function OnboardingSteps({ activeStep }: { activeStep: 1 | 2 }) {
  return (
    <div className="mb-5 flex items-center gap-2 text-[11px] sm:gap-3 sm:text-xs">
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold ${
            activeStep === 2
              ? 'bg-emerald-600 text-white'
              : 'bg-[#0B162C] text-white dark:bg-blue-600'
          }`}
        >
          {activeStep === 2 ? <Check className="h-3.5 w-3.5" /> : '1'}
        </span>
        <span
          className={
            activeStep === 1
              ? 'font-semibold text-[#0B162C] dark:text-white'
              : 'font-medium text-emerald-700 dark:text-emerald-400'
          }
        >
          Mon compte
        </span>
      </div>

      <div className="h-px min-w-[12px] flex-1 bg-slate-200 dark:bg-slate-800" />

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <span
          className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-semibold ${
            activeStep === 2
              ? 'bg-[#0B162C] text-white dark:bg-blue-600'
              : 'border border-slate-300 text-slate-400 dark:border-slate-700 dark:text-slate-500'
          }`}
        >
          2
        </span>
        <span
          className={
            activeStep === 2
              ? 'font-semibold text-[#0B162C] dark:text-white'
              : 'text-slate-400 dark:text-slate-500'
          }
        >
          Mon espace
        </span>
      </div>
    </div>
  );
}

function AuthShell({
  title,
  subtitle,
  children,
  wide = false,
  topSlot,
  hideBackLink = false,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  wide?: boolean;
  topSlot?: React.ReactNode;
  hideBackLink?: boolean;
}) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#F6F8FC] px-3.5 py-6 dark:bg-[#090F1D] sm:px-4 sm:py-10">
      <div className={`w-full ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
        <div className={`mb-5 flex flex-wrap items-center gap-3 sm:mb-6 ${hideBackLink ? 'justify-center' : 'justify-between'}`}>
          {!hideBackLink && (
            <Link to="/" className="inline-flex min-h-[36px] items-center gap-2 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">
              <ArrowLeft className="h-3.5 w-3.5" />
              Retour à l’accueil
            </Link>
          )}
          <SoraLogo />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 dark:border-slate-800 dark:bg-[#0D1526]">
          {topSlot}
          <h1 className="font-display text-xl font-bold tracking-tight text-[#0B162C] dark:text-white sm:text-2xl">{title}</h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>
          <div className="mt-5 sm:mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}

interface AuthErrorState {
  message: string;
  isUnauthorizedDomain?: boolean;
}

function parseAuthError(err: unknown, fallback: string): AuthErrorState {
  if (err instanceof ApiError) return { message: err.message };
  const msg = err instanceof Error ? err.message : '';
  if (msg.includes('auth/unauthorized-domain')) {
    return {
      isUnauthorizedDomain: true,
      message: 'Ce domaine n’est pas encore autorisé pour la connexion Google.',
    };
  }
  if (msg.includes('popup-closed-by-user')) {
    return { message: 'Fenêtre de connexion Google fermée avant la fin.' };
  }
  if (msg.includes('popup-blocked')) {
    return { message: 'Veuillez autoriser l’ouverture de la fenêtre Google dans votre navigateur.' };
  }
  return { message: msg || fallback };
}

function AuthErrorAlert({ error }: { error: AuthErrorState | null }) {
  const [copied, setCopied] = useState(false);

  if (!error) return null;

  if (!error.isUnauthorizedDomain) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
        {error.message}
      </div>
    );
  }

  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';
  const firebaseAuthSettingsUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/settings`;

  const copyHost = async () => {
    if (!currentHost || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(currentHost);
      setCopied(true);
      toast.success('Domaine copié ! Ajoute-le dans Firebase → Authorized domains.');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.error('Copie impossible automatiquement.');
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-100">
      <div className="space-y-1">
        <p className="font-semibold">Autorisation du domaine requise (1 fois)</p>
        <p className="leading-relaxed text-amber-900/90 dark:text-amber-200/85">
          Copie le domaine ci-dessous puis ajoute-le dans Firebase Console → <strong>Authorized domains</strong> :
        </p>
      </div>
      {currentHost && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-300/80 bg-white px-3 py-2 dark:border-amber-800 dark:bg-[#0B162C]">
          <code className="truncate font-mono text-[11px] font-semibold text-slate-900 dark:text-white">
            {currentHost}
          </code>
          <button
            type="button"
            onClick={copyHost}
            className="inline-flex shrink-0 items-center gap-1 rounded-md bg-amber-100 px-2 py-1 text-[11px] font-semibold text-amber-950 hover:bg-amber-200 dark:bg-amber-900/60 dark:text-amber-100 cursor-pointer"
          >
            {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            {copied ? 'Copié' : 'Copier'}
          </button>
        </div>
      )}
      <a
        href={firebaseAuthSettingsUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#0B162C] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
      >
        Ouvrir Firebase Console · Authorized domains
        <ExternalLink className="h-3.5 w-3.5" />
      </a>
    </div>
  );
}

export function InstallAdminPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { setSession } = useAuth();
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState<AuthErrorState | null>(null);

  const handleInstallAdmin = async () => {
    setServerError(null);
    setLoading(true);
    try {
      const data = await installAdminWithGoogle();
      setSession({ token: 'firebase-session', user: data.user, profile: data.profile });
      await qc.invalidateQueries({ queryKey: ['public-config'] });
      toast.success('Compte Administrateur installé avec succès dans le cloud !');
      navigate('/admin', { replace: true });
    } catch (err) {
      setServerError(parseAuthError(err, 'Installation du compte administrateur impossible.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Installation de l’Administrateur SORA"
      subtitle="Connecte ton compte Google Administrateur en un clic pour initialiser la plateforme."
      hideBackLink
      topSlot={
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-blue-200/80 bg-blue-50/70 p-3.5 text-xs text-blue-950 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-100">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold">Initialisation unique · Cloud Firebase</p>
            <p className="leading-relaxed text-blue-800/90 dark:text-blue-200/80">
              Accès complet à la console de supervision (validation Wave / Orange Money, gestion des comptes) et espace académique inclus.
            </p>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <AuthErrorAlert error={serverError} />

        <Button
          type="button"
          variant="primary"
          size="lg"
          className="w-full"
          disabled={loading}
          onClick={handleInstallAdmin}
        >
          <GoogleIcon className="h-4 w-4 rounded-full bg-white p-0.5" />
          {loading ? 'Initialisation en cours...' : 'Installer l’Administrateur avec Google'}
        </Button>

        <p className="text-center text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          Une fois activé, SORA s’ouvre automatiquement aux inscriptions étudiants.
        </p>
      </div>
    </AuthShell>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { setSession } = useAuth();
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState<AuthErrorState | null>(null);

  const handleGoogleSignIn = async () => {
    setServerError(null);
    setLoading(true);
    try {
      const data = await signInOrRegisterStudentWithGoogle();
      setSession({ token: 'firebase-session', user: data.user, profile: data.profile });
      if (data.user.roleSlug === 'admin' && !data.profile) {
        toast.success(`Bon retour, ${data.user.firstName} !`);
        navigate('/admin', { replace: true });
      } else if (!data.user.hasPaidAccess) {
        toast.info('Active ton accès SORA via Wave ou Orange Money (15 000 FCFA) pour continuer.');
        navigate('/activation', { replace: true });
      } else if (data.profile) {
        toast.success(`Bon retour, ${data.user.firstName} !`);
        navigate('/app', { replace: true });
      } else {
        toast.info('Compte connecté. Finalise maintenant la création de ton espace académique.');
        navigate('/setup-space', { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiError && err.payload?.code === 'ADMIN_SETUP_REQUIRED') {
        await qc.invalidateQueries({ queryKey: ['public-config'] });
        toast.info('Installez d’abord le compte Administrateur de SORA.');
        navigate('/install-admin', { replace: true });
        return;
      }
      setServerError(parseAuthError(err, 'Connexion impossible.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Connexion à SORA"
      subtitle="Connecte-toi en un clic avec ton compte Google pour retrouver ton espace académique synchronisé dans le cloud."
    >
      <div className="space-y-4">
        <AuthErrorAlert error={serverError} />

        <Button
          type="button"
          variant="primary"
          size="lg"
          className="w-full"
          disabled={loading}
          onClick={handleGoogleSignIn}
        >
          <GoogleIcon className="h-4 w-4 rounded-full bg-white p-0.5" />
          {loading ? 'Connexion en cours...' : 'Continuer avec Google'}
        </Button>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-300">
          Authentification sécurisée Firebase · Tes semestres, notes et ressources restent accessibles sur mobile, ordinateur et Vercel.
        </div>

        <p className="pt-1 text-center text-xs text-slate-500 dark:text-slate-400">
          Première visite sur SORA ?{' '}
          <Link to="/register" className="font-semibold text-accent hover:underline">
            Créer mon compte
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const { setSession } = useAuth();
  const [loading, setLoading] = useState(false);
  const [serverError, setServerError] = useState<AuthErrorState | null>(null);

  const requireAccountFirst = Boolean((location.state as { requireAccountFirst?: boolean } | null)?.requireAccountFirst);

  const handleGoogleRegister = async () => {
    setServerError(null);
    setLoading(true);
    try {
      const data = await signInOrRegisterStudentWithGoogle();
      setSession({ token: 'firebase-session', user: data.user, profile: data.profile });
      await qc.invalidateQueries({ queryKey: ['public-config'] });
      if (data.user.roleSlug === 'admin') {
        toast.success('Compte Administrateur connecté !');
        navigate('/admin', { replace: true });
      } else if (data.user.hasPaidAccess) {
        toast.success(data.profile ? 'Bon retour sur SORA !' : 'Configure maintenant ton espace académique.');
        navigate(data.profile ? '/app' : '/setup-space', { replace: true });
      } else {
        toast.success('Compte créé ! Finalise le versement de 15 000 FCFA via Wave ou Orange Money pour débloquer SORA.');
        navigate('/activation', { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiError && err.payload?.code === 'ADMIN_SETUP_REQUIRED') {
        await qc.invalidateQueries({ queryKey: ['public-config'] });
        navigate('/install-admin', { replace: true });
        return;
      }
      setServerError(parseAuthError(err, 'Création du compte impossible.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Créer ton compte SORA"
      subtitle="Commence par connecter ton compte Google. Tu pourras ensuite activer ton accès et configurer ton espace académique."
      topSlot={<OnboardingSteps activeStep={1} />}
    >
      <div className="space-y-4">
        {requireAccountFirst && (
          <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-200">
            Avant de créer un espace dans SORA, connecte d’abord ton compte Google.
          </div>
        )}

        <AuthErrorAlert error={serverError} />

        <Button
          type="button"
          variant="primary"
          size="lg"
          className="w-full"
          disabled={loading}
          onClick={handleGoogleRegister}
        >
          <GoogleIcon className="h-4 w-4 rounded-full bg-white p-0.5" />
          {loading ? 'Création du compte...' : 'Créer mon compte avec Google'}
        </Button>

        <p className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-300">
          L’activation complète des fonctionnalités de SORA nécessite un règlement unique de{' '}
          <strong className="font-mono tabular-nums text-[#0B162C] dark:text-white">15 000 FCFA</strong> via{' '}
          <strong>Wave</strong> ou <strong>Orange Money</strong> sur le compte marchand officiel SORA.
        </p>

        <p className="pt-1 text-center text-xs text-slate-500 dark:text-slate-400">
          Tu as déjà un compte ?{' '}
          <Link to="/login" className="font-semibold text-accent hover:underline">
            Se connecter
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}

const setupSpaceSchema = z.object({
  institution_name: z.string().min(2, 'Établissement requis'),
  country: z.string().min(2, 'Pays requis'),
  study_level: z.string().min(2, 'Niveau d’études requis'),
  field_of_study: z.string().min(2, 'Filière requise'),
  specialty: z.string().optional().default(''),
  academic_year: z.string().min(4, 'Année académique requise'),
  seed_starter: z.boolean().default(true),
});

export function SetupSpacePage() {
  const navigate = useNavigate();
  const { user, updateUserLocal, logout } = useAuth();
  const [serverError, setServerError] = useState('');

  const { data: pub } = useQuery({
    queryKey: ['public-config'],
    queryFn: () =>
      apiRequest<{
        institutions: Array<{ id: number; name: string; country: string }>;
      }>('/api/public/config'),
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof setupSpaceSchema>, unknown, z.output<typeof setupSpaceSchema>>({
    resolver: zodResolver(setupSpaceSchema),
    defaultValues: {
      country: 'Sénégal',
      study_level: 'Licence 3 (L3)',
      academic_year: '2026-2027',
      seed_starter: true,
    },
  });

  const onSubmit = async (values: z.output<typeof setupSpaceSchema>) => {
    setServerError('');
    try {
      const data = await apiRequest<{ user: AuthUser; profile: AcademicProfile }>('/api/auth/setup-space', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      updateUserLocal(data.user, data.profile);
      toast.success('Bienvenue sur SORA ! Votre espace académique est prêt.');
      navigate('/app', { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Création de l’espace impossible.');
    }
  };

  return (
    <AuthShell
      title="Créer ton espace académique"
      subtitle="Ton compte est prêt. Renseigne ton parcours universitaire pour créer ton espace personnel SORA."
      wide
      topSlot={<OnboardingSteps activeStep={2} />}
    >
      {user && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/40">
          <div className="min-w-0 break-words text-slate-600 dark:text-slate-300">
            Compte connecté :{' '}
            <strong className="text-[#0B162C] dark:text-white">
              {user.firstName} {user.lastName}
            </strong>{' '}
            <span className="break-all text-slate-400">({user.email})</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {user.roleSlug === 'admin' && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1 font-semibold text-accent hover:underline"
              >
                <Shield className="h-3.5 w-3.5" />
                Console Admin
              </Link>
            )}
            <button
              type="button"
              onClick={async () => {
                await logout();
                navigate('/login');
              }}
              className="inline-flex items-center gap-1 font-medium text-slate-500 hover:text-red-600 dark:text-slate-400 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Changer de compte
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
        {serverError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            {serverError}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <FieldLabel htmlFor="space-institution">Établissement</FieldLabel>
            <Input
              id="space-institution"
              list="sora-institutions-list"
              placeholder="Ex. Université Cheikh Anta Diop"
              {...register('institution_name')}
            />
            <datalist id="sora-institutions-list">
              {(pub?.institutions || []).map((inst) => (
                <option key={inst.id} value={inst.name} />
              ))}
            </datalist>
            {errors.institution_name && <p className="mt-1 text-xs text-red-600">{errors.institution_name.message}</p>}
          </div>

          <div>
            <FieldLabel htmlFor="space-country">Pays</FieldLabel>
            <Input id="space-country" placeholder="Sénégal, France, Canada..." {...register('country')} />
            {errors.country && <p className="mt-1 text-xs text-red-600">{errors.country.message}</p>}
          </div>

          <div>
            <FieldLabel htmlFor="space-level">Niveau d’études</FieldLabel>
            <Select id="space-level" {...register('study_level')}>
              {STUDY_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </Select>
            {errors.study_level && <p className="mt-1 text-xs text-red-600">{errors.study_level.message}</p>}
          </div>

          <div>
            <FieldLabel htmlFor="space-year">Année académique</FieldLabel>
            <Input id="space-year" placeholder="2026-2027" {...register('academic_year')} />
            {errors.academic_year && <p className="mt-1 text-xs text-red-600">{errors.academic_year.message}</p>}
          </div>

          <div>
            <FieldLabel htmlFor="space-field">Filière</FieldLabel>
            <Input id="space-field" placeholder="Informatique, Droit, Médecine..." {...register('field_of_study')} />
            {errors.field_of_study && <p className="mt-1 text-xs text-red-600">{errors.field_of_study.message}</p>}
          </div>

          <div>
            <FieldLabel htmlFor="space-specialty" optional>
              Spécialité
            </FieldLabel>
            <Input id="space-specialty" placeholder="Génie Logiciel, Droit des Affaires..." {...register('specialty')} />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/40">
          <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" className="mt-0.5 rounded border-slate-300" {...register('seed_starter')} />
            <span>
              <strong>Pré-remplir un semestre modèle</strong> (Semestre 1, 1 UE, 1 matière et une fiche de départ pour prendre en main SORA immédiatement).
            </span>
          </label>
        </div>

        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Création de votre espace...' : 'Créer mon espace SORA'}
        </Button>
      </form>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  return (
    <AuthShell
      title="Accès au compte Google"
      subtitle="SORA utilise l’authentification sécurisée Google : votre mot de passe est protégé directement par Google."
    >
      <div className="space-y-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
        <p className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
          Si vous avez oublié le mot de passe de votre compte Google, réinitialisez-le directement depuis la page de récupération officielle de Google, puis revenez vous connecter sur SORA.
        </p>
        <a
          href="https://accounts.google.com/signin/recovery"
          target="_blank"
          rel="noopener noreferrer"
          className="block"
        >
          <Button type="button" variant="primary" size="lg" className="w-full">
            <KeyRound className="h-4 w-4" />
            Récupérer mon compte Google
          </Button>
        </a>
        <p className="text-center text-xs text-slate-500">
          <Link to="/login" className="text-accent hover:underline">
            Retour à la connexion
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
