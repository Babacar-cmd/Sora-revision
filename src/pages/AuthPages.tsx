import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { ArrowLeft, Eye, EyeOff, KeyRound, Shield } from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { AcademicProfile, AuthUser } from '../types/sora';
import { Button, FieldLabel, Input, Select, SoraLogo } from '../components/ui/primitives';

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

function AuthShell({
  title,
  subtitle,
  children,
  wide = false,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="min-h-screen bg-[#F6F8FC] px-4 py-10 dark:bg-[#090F1D] flex flex-col items-center justify-center">
      <div className={`w-full ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
        <div className="mb-6 flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" />
            Retour à l’accueil
          </Link>
          <SoraLogo />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 dark:border-slate-800 dark:bg-[#0D1526]">
          <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C] dark:text-white">{title}</h1>
          <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </div>
  );
}

const loginSchema = z.object({
  email: z.string().email('Adresse e-mail invalide'),
  password: z.string().min(1, 'Mot de passe requis'),
});

export function LoginPage() {
  const navigate = useNavigate();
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
      toast.success(`Bon retour, ${data.user.firstName} !`);
      navigate('/app');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Connexion impossible.');
    }
  };

  return (
    <AuthShell
      title="Connexion à SORA"
      subtitle="Accède à ton espace académique personnel et à toutes tes ressources."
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
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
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
          Nouveau sur SORA ?{' '}
          <Link to="/register" className="font-semibold text-accent hover:underline">
            Créer mon espace gratuitement
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}

const registerSchema = z.object({
  first_name: z.string().min(2, 'Prénom requis'),
  last_name: z.string().min(2, 'Nom requis'),
  email: z.string().email('Adresse e-mail invalide'),
  password: z.string().min(8, '8 caractères minimum'),
  institution_name: z.string().min(2, 'Établissement requis'),
  country: z.string().min(2, 'Pays requis'),
  study_level: z.string().min(2, 'Niveau d’études requis'),
  field_of_study: z.string().min(2, 'Filière requise'),
  specialty: z.string().optional().default(''),
  academic_year: z.string().min(4, 'Année académique requise'),
  seed_starter: z.boolean().default(true),
  as_admin: z.boolean().default(false),
  admin_passcode: z.string().optional().default(''),
});

export function RegisterPage() {
  const navigate = useNavigate();
  const { setSession } = useAuth();
  const [serverError, setServerError] = useState('');

  const { data: pub } = useQuery({
    queryKey: ['public-config'],
    queryFn: () =>
      apiRequest<{
        institutions: Array<{ id: number; name: string; country: string }>;
        adminBootstrapAvailable: boolean;
        adminPasscodeConfigured: boolean;
        hasAdminAccount: boolean;
      }>('/api/public/config'),
  });

  const {
    register,
    watch,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof registerSchema>, unknown, z.output<typeof registerSchema>>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      country: 'Sénégal',
      study_level: 'Licence 3 (L3)',
      academic_year: '2026-2027',
      seed_starter: true,
      as_admin: false,
    },
  });

  const asAdmin = watch('as_admin');

  const onSubmit = async (values: z.output<typeof registerSchema>) => {
    setServerError('');
    try {
      const data = await apiRequest<{
        token: string;
        user: AuthUser;
        profile: AcademicProfile | null;
        verificationToken?: string;
      }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(values),
      });
      setSession(data);
      toast.success(
        data.user.roleSlug === 'admin'
          ? 'Compte Administrateur et espace étudiant personnel créés !'
          : 'Bienvenue sur SORA ! Votre espace académique est prêt.'
      );
      navigate('/app');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Inscription impossible.');
    }
  };

  return (
    <AuthShell
      title="Créer ton espace SORA"
      subtitle="Renseigne ton parcours universitaire pour personnaliser immédiatement ton tableau de bord."
      wide
    >
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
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

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <FieldLabel htmlFor="reg-email">Adresse e-mail</FieldLabel>
            <Input id="reg-email" type="email" placeholder="aminata.diop@universite.edu" {...register('email')} />
            {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>}
          </div>
          <div>
            <FieldLabel htmlFor="reg-password">Mot de passe (8 caractères min.)</FieldLabel>
            <Input id="reg-password" type="password" placeholder="••••••••" {...register('password')} />
            {errors.password && <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>}
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
          <p className="mb-3 text-xs font-semibold text-slate-700 dark:text-slate-300">Parcours académique</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <FieldLabel htmlFor="reg-institution">Établissement</FieldLabel>
              <Input
                id="reg-institution"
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
              <FieldLabel htmlFor="reg-country">Pays</FieldLabel>
              <Input id="reg-country" placeholder="Sénégal, France, Canada..." {...register('country')} />
              {errors.country && <p className="mt-1 text-xs text-red-600">{errors.country.message}</p>}
            </div>

            <div>
              <FieldLabel htmlFor="reg-level">Niveau d’études</FieldLabel>
              <Select id="reg-level" {...register('study_level')}>
                {STUDY_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </Select>
              {errors.study_level && <p className="mt-1 text-xs text-red-600">{errors.study_level.message}</p>}
            </div>

            <div>
              <FieldLabel htmlFor="reg-year">Année académique</FieldLabel>
              <Input id="reg-year" placeholder="2026-2027" {...register('academic_year')} />
              {errors.academic_year && <p className="mt-1 text-xs text-red-600">{errors.academic_year.message}</p>}
            </div>

            <div>
              <FieldLabel htmlFor="reg-field">Filière</FieldLabel>
              <Input id="reg-field" placeholder="Informatique, Droit, Médecine..." {...register('field_of_study')} />
              {errors.field_of_study && <p className="mt-1 text-xs text-red-600">{errors.field_of_study.message}</p>}
            </div>

            <div>
              <FieldLabel htmlFor="reg-specialty" optional>
                Spécialité
              </FieldLabel>
              <Input id="reg-specialty" placeholder="Génie Logiciel, Droit des Affaires..." {...register('specialty')} />
            </div>
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-900/40">
          <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input type="checkbox" className="mt-0.5 rounded border-slate-300" {...register('seed_starter')} />
            <span>
              <strong>Pré-remplir un semestre modèle</strong> (Semestre 1, 2 UE, 3 matières et une fiche de départ pour prendre en main SORA immédiatement).
            </span>
          </label>

          {pub?.adminBootstrapAvailable && (
            <div className="border-t border-slate-200 pt-3 dark:border-slate-800">
              <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" className="mt-0.5 rounded border-slate-300" {...register('as_admin')} />
                <span className="flex-1">
                  <strong className="inline-flex items-center gap-1.5 text-[#0B162C] dark:text-white">
                    <Shield className="h-3.5 w-3.5 text-accent" />
                    {pub.hasAdminAccount
                      ? 'Créer avec le rôle Administrateur (code requis)'
                      : 'Configuration initiale : revendiquer le compte Administrateur'}
                  </strong>
                  <span className="mt-0.5 block text-slate-500 dark:text-slate-400">
                    Vous disposerez à la fois de la console d’administration et de votre propre espace étudiant complet.
                  </span>
                </span>
              </label>

              {asAdmin && pub.adminPasscodeConfigured && (
                <div className="mt-3">
                  <FieldLabel htmlFor="reg-passcode">Code secret administrateur (SORA_ADMIN_PASSCODE)</FieldLabel>
                  <Input id="reg-passcode" type="password" placeholder="Saisir le code administrateur" {...register('admin_passcode')} />
                </div>
              )}
            </div>
          )}
        </div>

        <Button type="submit" variant="primary" size="lg" className="w-full" disabled={isSubmitting}>
          {isSubmitting ? 'Création de votre espace...' : 'Créer mon espace SORA'}
        </Button>

        <p className="text-center text-xs text-slate-500 dark:text-slate-400">
          Déjà inscrit ?{' '}
          <Link to="/login" className="font-semibold text-accent hover:underline">
            Se connecter
          </Link>
        </p>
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
  const [previewCode, setPreviewCode] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const data = await apiRequest<{ message: string; previewResetCode?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      toast.success(data.message);
      if (data.previewResetCode) {
        setPreviewCode(data.previewResetCode);
        setCode(data.previewResetCode);
      }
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
          ? 'Saisis ton adresse e-mail pour recevoir un code de réinitialisation temporaire.'
          : 'Saisis le code reçu et choisis un nouveau mot de passe sécurisé.'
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
            {loading ? 'Génération...' : 'Générer le code de réinitialisation'}
          </Button>
          <p className="text-center text-xs text-slate-500">
            <Link to="/login" className="text-accent hover:underline">
              Retour à la connexion
            </Link>
          </p>
        </form>
      ) : (
        <form onSubmit={handleReset} className="space-y-4">
          {previewCode && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-200">
              Code temporaire généré : <strong className="font-mono">{previewCode}</strong>
            </div>
          )}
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
        </form>
      )}
    </AuthShell>
  );
}
