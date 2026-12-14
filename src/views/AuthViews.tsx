import React, { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { ArrowLeft, Check, Eye, EyeOff, KeyRound, LogOut, Shield, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError } from '../models/apiClient';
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

const installAdminSchema = z
  .object({
    first_name: z.string().trim().min(2, 'Prénom requis'),
    last_name: z.string().trim().min(2, 'Nom requis'),
    email: z.string().trim().email('Adresse e-mail invalide'),
    password: z.string().min(8, '8 caractères minimum'),
    confirm_password: z.string().min(1, 'Veuillez confirmer le mot de passe'),
    admin_passcode: z.string().optional().default(''),
  })
  .refine((data) => data.password === data.confirm_password, {
    message: 'Les mots de passe ne correspondent pas',
    path: ['confirm_password'],
  });

export function InstallAdminPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { setSession } = useAuth();
  const [showPwd, setShowPwd] = useState(false);
  const [serverError, setServerError] = useState('');

  const { data: pub } = useQuery({
    queryKey: ['public-config'],
    queryFn: () =>
      apiRequest<{
        adminBootstrapAvailable: boolean;
        adminPasscodeConfigured: boolean;
        hasAdminAccount: boolean;
        requiresAdminSetup?: boolean;
      }>('/api/public/config'),
  });

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof installAdminSchema>, unknown, z.output<typeof installAdminSchema>>({
    resolver: zodResolver(installAdminSchema),
    defaultValues: {
      admin_passcode: '',
    },
  });

  const onSubmit = async (values: z.output<typeof installAdminSchema>) => {
    setServerError('');
    try {
      const data = await apiRequest<{
        token: string;
        user: AuthUser;
        profile: AcademicProfile | null;
        verificationToken?: string;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          first_name: values.first_name,
          last_name: values.last_name,
          email: values.email,
          password: values.password,
          as_admin: true,
          admin_passcode: values.admin_passcode,
        }),
      });
      setSession(data);
      await qc.invalidateQueries({ queryKey: ['public-config'] });
      toast.success('Compte Administrateur installé avec succès !');
      navigate('/admin', { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Installation du compte administrateur impossible.');
    }
  };

  return (
    <AuthShell
      title="Installation de l’Administrateur SORA"
      subtitle="Avant toute utilisation de la plateforme, créez le compte Administrateur principal pour initialiser SORA."
      hideBackLink
      topSlot={
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-blue-200/80 bg-blue-50/70 p-3.5 text-xs text-blue-950 dark:border-blue-800/70 dark:bg-blue-950/40 dark:text-blue-100">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold">Étape 1 obligatoire · Initialisation sécurisée</p>
            <p className="leading-relaxed text-blue-800/90 dark:text-blue-200/80">
              Ce compte dispose de l’accès complet à la console d’administration (validation des paiements Wave/Orange Money, gestion des utilisateurs et paramètres) ainsi que de son espace académique personnel exempté.
            </p>
          </div>
        </div>
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {serverError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            {serverError}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <FieldLabel htmlFor="admin-firstname">Prénom</FieldLabel>
            <Input id="admin-firstname" placeholder="Babacar" {...register('first_name')} />
            {errors.first_name && <p className="mt-1 text-xs text-red-600">{errors.first_name.message}</p>}
          </div>
          <div>
            <FieldLabel htmlFor="admin-lastname">Nom</FieldLabel>
            <Input id="admin-lastname" placeholder="Mbow" {...register('last_name')} />
            {errors.last_name && <p className="mt-1 text-xs text-red-600">{errors.last_name.message}</p>}
          </div>
        </div>

        <div>
          <FieldLabel htmlFor="admin-email">Adresse e-mail administrateur</FieldLabel>
          <Input id="admin-email" type="email" placeholder="admin@sora.edu" {...register('email')} />
          {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
        </div>

        <div>
          <FieldLabel htmlFor="admin-password">Mot de passe (8 caractères min.)</FieldLabel>
          <div className="relative">
            <Input
              id="admin-password"
              type={showPwd ? 'text' : 'password'}
              placeholder="••••••••"
              className="pr-10"
              {...register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPwd((v) => !v)}
              aria-label="Afficher le mot de passe"
              className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>}
        </div>

        <div>
          <FieldLabel htmlFor="admin-confirm-password">Confirmer le mot de passe</FieldLabel>
          <Input
            id="admin-confirm-password"
            type={showPwd ? 'text' : 'password'}
            placeholder="••••••••"
            {...register('confirm_password')}
          />
          {errors.confirm_password && <p className="mt-1 text-xs text-red-600">{errors.confirm_password.message}</p>}
        </div>

        {pub?.adminPasscodeConfigured && (
          <div>
            <FieldLabel htmlFor="admin-passcode">Code secret administrateur</FieldLabel>
            <Input
              id="admin-passcode"
              type="password"
              placeholder="Saisir le code de déploiement"
              {...register('admin_passcode')}
            />
          </div>
        )}

        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={isSubmitting}>
          <Shield className="h-4 w-4" />
          {isSubmitting ? 'Installation en cours...' : 'Installer le compte Administrateur'}
        </Button>
      </form>
    </AuthShell>
  );
}

const loginSchema = z.object({
  email: z.string().email('Adresse e-mail invalide'),
  password: z.string().min(1, 'Mot de passe requis'),
});

export function LoginPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { setSession } = useAuth();
  const [showPwd, setShowPwd] = useState(false);
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof loginSchema>>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: z.infer<typeof loginSchema>) => {
    setServerError('');
    try {
      const data = await apiRequest<{ token: string; user: AuthUser; profile: AcademicProfile | null }>(
        '/api/auth/login',
        { method: 'POST', body: JSON.stringify(values) }
      );
      setSession(data);
      if (data.user.roleSlug === 'admin' && !data.profile) {
        toast.success(`Bon retour, ${data.user.firstName} !`);
        navigate('/admin');
      } else if (!data.user.hasPaidAccess) {
        toast.info('Active ton accès SORA via Wave ou Orange Money (15 000 FCFA) pour continuer.');
        navigate('/activation');
      } else if (data.profile) {
        toast.success(`Bon retour, ${data.user.firstName} !`);
        navigate('/app');
      } else {
        toast.info('Compte connecté. Finalise maintenant la création de ton espace académique.');
        navigate('/setup-space');
      }
    } catch (err) {
      if (err instanceof ApiError && err.payload?.code === 'ADMIN_SETUP_REQUIRED') {
        await qc.invalidateQueries({ queryKey: ['public-config'] });
        toast.info('Installez d’abord le compte Administrateur de SORA.');
        navigate('/install-admin', { replace: true });
        return;
      }
      setServerError(err instanceof ApiError ? err.message : 'Connexion impossible.');
    }
  };

  return (
    <AuthShell
      title="Connexion à SORA"
      subtitle="Connecte-toi à ton compte pour accéder à ton espace académique."
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {serverError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            {serverError}
          </div>
        )}

        <div>
          <FieldLabel htmlFor="login-email">Adresse e-mail</FieldLabel>
          <Input id="login-email" type="email" placeholder="prenom.nom@universite.edu" {...register('email')} />
          {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <label htmlFor="login-password" className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Mot de passe
            </label>
            <Link to="/forgot-password" className="text-xs font-medium text-accent hover:underline">
              Mot de passe oublié ?
            </Link>
          </div>
          <div className="relative">
            <Input
              id="login-password"
              type={showPwd ? 'text' : 'password'}
              placeholder="Votre mot de passe"
              className="pr-10"
              {...register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPwd((v) => !v)}
              aria-label="Afficher le mot de passe"
              className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>}
        </div>

        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Connexion...' : 'Se connecter'}
        </Button>

        <p className="pt-2 text-center text-xs text-slate-500 dark:text-slate-400">
          Pas encore de compte ?{' '}
          <Link to="/register" className="font-semibold text-accent hover:underline">
            Créer un compte gratuitement
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}

const registerAccountSchema = z
  .object({
    first_name: z.string().min(2, 'Prénom requis'),
    last_name: z.string().min(2, 'Nom requis'),
    email: z.string().email('Adresse e-mail invalide'),
    password: z.string().min(8, '8 caractères minimum'),
    confirm_password: z.string().min(1, 'Veuillez confirmer le mot de passe'),
    as_admin: z.boolean().default(false),
    admin_passcode: z.string().optional().default(''),
  })
  .refine((data) => data.password === data.confirm_password, {
    message: 'Les mots de passe ne correspondent pas',
    path: ['confirm_password'],
  });

export function RegisterPage({ setupMode = false }: { setupMode?: boolean }) {
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const { setSession } = useAuth();
  const [showPwd, setShowPwd] = useState(false);
  const [serverError, setServerError] = useState('');

  const requireAccountFirst = Boolean((location.state as { requireAccountFirst?: boolean } | null)?.requireAccountFirst);

  const { data: pub } = useQuery({
    queryKey: ['public-config'],
    queryFn: () =>
      apiRequest<{
        adminBootstrapAvailable: boolean;
        adminPasscodeConfigured: boolean;
        hasAdminAccount: boolean;
      }>('/api/public/config'),
  });

  const {
    register,
    watch,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof registerAccountSchema>, unknown, z.output<typeof registerAccountSchema>>({
    resolver: zodResolver(registerAccountSchema),
    defaultValues: {
      as_admin: false,
      admin_passcode: '',
    },
  });

  const asAdmin = watch('as_admin');
  const initialInstall = setupMode || pub?.hasAdminAccount === false;

  useEffect(() => {
    if (initialInstall) setValue('as_admin', true);
  }, [initialInstall, setValue]);

  if (setupMode && pub?.hasAdminAccount) {
    return <Navigate to="/login" replace />;
  }

  const onSubmit = async (values: z.output<typeof registerAccountSchema>) => {
    setServerError('');
    try {
      const data = await apiRequest<{
        token: string;
        user: AuthUser;
        profile: AcademicProfile | null;
        verificationToken?: string;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          first_name: values.first_name,
          last_name: values.last_name,
          email: values.email,
          password: values.password,
          as_admin: initialInstall || values.as_admin,
          admin_passcode: values.admin_passcode,
        }),
      });
      setSession(data);
      await qc.invalidateQueries({ queryKey: ['public-config'] });
      if (data.user.hasPaidAccess) {
        toast.success('Compte Administrateur créé ! Configure maintenant ton espace académique.');
        navigate('/setup-space', { replace: true });
      } else {
        toast.success('Compte créé ! Finalise le versement de 15 000 FCFA via Wave ou Orange Money pour débloquer SORA.');
        navigate('/activation', { replace: true });
      }
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Création du compte impossible.');
    }
  };

  return (
    <AuthShell
      title={initialInstall ? 'Installer SORA' : 'Créer ton compte SORA'}
      subtitle={
        initialInstall
          ? 'Commence par créer le compte administrateur principal. Il sera nécessaire avant l’ouverture des comptes étudiants.'
          : 'Commence par créer ton compte personnel. Tu pourras ensuite configurer ton espace académique.'
      }
      topSlot={initialInstall ? (
        <div className="mb-5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-3 text-xs leading-relaxed text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-200">
          <strong className="font-semibold">Première installation</strong>
          <span className="mt-1 block">Ce premier compte recevra automatiquement les droits administrateur de SORA.</span>
        </div>
      ) : <OnboardingSteps activeStep={1} />}
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        {requireAccountFirst && (
          <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/50 dark:text-blue-200">
            Avant de créer un espace dans SORA, crée d’abord ton compte personnel ou connecte-toi.
          </div>
        )}

        {serverError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300">
            {serverError}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <FieldLabel htmlFor="reg-firstname">Prénom</FieldLabel>
            <Input id="reg-firstname" placeholder="Aminata" {...register('first_name')} />
            {errors.first_name && <p className="mt-1 text-xs text-red-600">{errors.first_name.message}</p>}
          </div>
          <div>
            <FieldLabel htmlFor="reg-lastname">Nom</FieldLabel>
            <Input id="reg-lastname" placeholder="Diop" {...register('last_name')} />
            {errors.last_name && <p className="mt-1 text-xs text-red-600">{errors.last_name.message}</p>}
          </div>
        </div>

        <div>
          <FieldLabel htmlFor="reg-email">Adresse e-mail</FieldLabel>
          <Input id="reg-email" type="email" placeholder="aminata.diop@universite.edu" {...register('email')} />
          {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
        </div>

        <div>
          <FieldLabel htmlFor="reg-password">Mot de passe (8 caractères min.)</FieldLabel>
          <div className="relative">
            <Input
              id="reg-password"
              type={showPwd ? 'text' : 'password'}
              placeholder="••••••••"
              className="pr-10"
              {...register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPwd((v) => !v)}
              aria-label="Afficher le mot de passe"
              className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>}
        </div>

        <div>
          <FieldLabel htmlFor="reg-confirm-password">Confirmer le mot de passe</FieldLabel>
          <Input
            id="reg-confirm-password"
            type={showPwd ? 'text' : 'password'}
            placeholder="••••••••"
            {...register('confirm_password')}
          />
          {errors.confirm_password && <p className="mt-1 text-xs text-red-600">{errors.confirm_password.message}</p>}
        </div>

        {initialInstall ? (
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-100">
            <strong className="inline-flex items-center gap-1.5">
              <Shield className="h-3.5 w-3.5" />
              Compte administrateur principal
            </strong>
            <span className="mt-1 block leading-relaxed">
              Ce compte pourra gérer les utilisateurs, les paiements et les paramètres de la plateforme.
            </span>
            {pub?.adminPasscodeConfigured && (
              <div className="mt-3">
                <FieldLabel htmlFor="reg-passcode">Code secret administrateur</FieldLabel>
                <Input id="reg-passcode" type="password" placeholder="Saisir le code administrateur" {...register('admin_passcode')} />
              </div>
            )}
          </div>
        ) : pub?.adminBootstrapAvailable ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-900/40">
            <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input type="checkbox" className="mt-0.5 rounded border-slate-300" {...register('as_admin')} />
              <span className="flex-1">
                <strong className="inline-flex items-center gap-1.5 text-[#0B162C] dark:text-white">
                  <Shield className="h-3.5 w-3.5 text-accent" />
                  Créer avec le rôle Administrateur (code requis)
                </strong>
                <span className="mt-0.5 block text-slate-500 dark:text-slate-400">
                  Vous disposerez à la fois de la console d’administration et de votre espace étudiant.
                </span>
              </span>
            </label>

            {asAdmin && pub.adminPasscodeConfigured && (
              <div className="mt-3">
                <FieldLabel htmlFor="reg-passcode">Code secret administrateur</FieldLabel>
                <Input id="reg-passcode" type="password" placeholder="Saisir le code administrateur" {...register('admin_passcode')} />
              </div>
            )}
          </div>
        ) : null}

        {!initialInstall && !asAdmin && (
          <p className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/40 dark:text-slate-300">
            L’activation complète des fonctionnalités de SORA nécessite un règlement unique de{' '}
            <strong className="font-mono tabular-nums text-[#0B162C] dark:text-white">15 000 FCFA</strong> via{' '}
            <strong>Wave</strong> ou <strong>Orange Money</strong> sur le compte marchand officiel SORA.
          </p>
        )}

        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Création du compte...' : 'Créer un compte gratuitement'}
        </Button>

        <p className="pt-1 text-center text-xs text-slate-500 dark:text-slate-400">
          Tu as déjà un compte ?{' '}
          <Link to="/login" className="font-semibold text-accent hover:underline">
            Se connecter
          </Link>
        </p>
      </form>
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
              <strong>Pré-remplir un semestre modèle</strong> (Semestre 1, 2 UE, 3 matières et une fiche de départ pour prendre en main SORA immédiatement).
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
  const navigate = useNavigate();
  const [step, setStep] = useState<'request' | 'reset'>('request');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const data = await apiRequest<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      toast.success(data.message);
      setStep('reset');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Erreur lors de la demande.');
    } finally {
      setLoading(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await apiRequest('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, code, new_password: newPassword }),
      });
      toast.success('Mot de passe réinitialisé. Vous pouvez vous connecter.');
      navigate('/login');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Code invalide ou expiré.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Réinitialiser le mot de passe"
      subtitle={
        step === 'request'
          ? 'Saisis ton adresse e-mail pour initier une demande sécurisée de réinitialisation.'
          : 'Saisis le code de vérification transmis et choisis un nouveau mot de passe.'
      }
    >
      {step === 'request' ? (
        <form onSubmit={handleRequest} className="space-y-4">
          <div>
            <FieldLabel htmlFor="fp-email">Adresse e-mail du compte</FieldLabel>
            <Input
              id="fp-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="prenom.nom@universite.edu"
            />
          </div>
          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={loading}>
            <KeyRound className="h-4 w-4" />
            {loading ? 'Envoi en cours...' : 'Demander un code de réinitialisation'}
          </Button>
          <p className="text-center text-xs text-slate-500">
            <Link to="/login" className="text-accent hover:underline">
              Retour à la connexion
            </Link>
          </p>
        </form>
      ) : (
        <form onSubmit={handleReset} className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300">
            Par mesure de sécurité, le code temporaire n’est jamais affiché dans le navigateur. Si un compte correspond à cette adresse, saisissez le code reçu (valide 30 minutes).
          </div>
          <div>
            <FieldLabel htmlFor="fp-code">Code de vérification</FieldLabel>
            <Input id="fp-code" required value={code} onChange={(e) => setCode(e.target.value)} className="font-mono" />
          </div>
          <div>
            <FieldLabel htmlFor="fp-newpwd">Nouveau mot de passe (8 caractères min.)</FieldLabel>
            <Input
              id="fp-newpwd"
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={loading}>
            {loading ? 'Enregistrement...' : 'Mettre à jour le mot de passe'}
          </Button>
          <p className="text-center text-xs text-slate-500">
            <button
              type="button"
              onClick={() => setStep('request')}
              className="text-accent hover:underline cursor-pointer"
            >
              Modifier l’adresse e-mail
            </button>
          </p>
        </form>
      )}
    </AuthShell>
  );
}
