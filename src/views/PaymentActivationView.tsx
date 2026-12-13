import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Check,
  Clock,
  ExternalLink,
  EyeOff,
  FolderKanban,
  HardDrive,
  KeyRound,
  Lock,
  LockKeyhole,
  LogOut,
  Moon,
  NotebookPen,
  Phone,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
  Unlock,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError } from '../models/apiClient';
import { useAuth } from '../controllers/AuthController';
import { formatDateTime } from '../lib/utils';
import type { AuthUser, PaymentConfig, PaymentProvider, PaymentRecord } from '../models/sora';
import { Button, Input, SoraLogo } from './components/ui/primitives';

export function WaveMark({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <img
      src="/assets/payments/wave.png"
      alt="Wave"
      referrerPolicy="no-referrer"
      className={`${className} rounded-xl object-cover shadow-xs`}
    />
  );
}

export function OrangeMoneyMark({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <img
      src="/assets/payments/orange_money.png"
      alt="Orange Money"
      referrerPolicy="no-referrer"
      className={`${className} rounded-xl object-cover shadow-xs`}
    />
  );
}

function formatSenegalPhoneInput(raw: string): string {
  const digits = raw.replace(/\D/g, '').replace(/^221/, '').slice(0, 9);
  const parts: string[] = [];
  if (digits.length > 0) parts.push(digits.slice(0, 2));
  if (digits.length > 2) parts.push(digits.slice(2, 5));
  if (digits.length > 5) parts.push(digits.slice(5, 7));
  if (digits.length > 7) parts.push(digits.slice(7, 9));
  return parts.join(' ');
}

function getDevicePlatform(): 'android' | 'ios' | 'desktop' {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/android/i.test(ua)) return 'android';
  if (/iPad|iPhone|iPod/i.test(ua)) return 'ios';
  return 'desktop';
}

function getAppLaunchUrl(provider: PaymentProvider, platform: 'android' | 'ios' | 'desktop'): string {
  if (provider === 'wave') {
    if (platform === 'android') {
      return 'intent://wave.com/#Intent;scheme=https;package=com.wave.personal;S.browser_fallback_url=https%3A%2F%2Fplay.google.com%2Fstore%2Fapps%2Fdetails%3Fid%3Dcom.wave.personal;end';
    }
    if (platform === 'ios') {
      return 'wave://';
    }
    return 'https://www.wave.com/fr/';
  }

  // Orange Money / Max it Sénégal
  if (platform === 'android') {
    return 'intent://orange.sn/#Intent;scheme=https;package=com.orange.myorange.osn;S.browser_fallback_url=https%3A%2F%2Fonelink.to%2Fmaxit;end';
  }
  if (platform === 'ios') {
    return 'https://onelink.to/maxit';
  }
  return 'https://onelink.to/maxit';
}

function triggerNativeLink(url: string) {
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener noreferrer';
  if (url.startsWith('http://') || url.startsWith('https://')) {
    a.target = '_blank';
  }
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

const INCLUDED_BENEFITS = [
  {
    icon: FolderKanban,
    title: 'Parcours académique illimité',
    desc: 'Années, semestres, UE et matières organisés avec clarté.',
  },
  {
    icon: NotebookPen,
    title: 'Notes enrichies hors connexion',
    desc: 'Rédaction fluide, sauvegarde automatique et synchronisation.',
  },
  {
    icon: HardDrive,
    title: 'Médiathèque universitaire privée',
    desc: 'PDF, supports de cours, vidéos et liens centralisés en sécurité.',
  },
];

export function PaymentActivationPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, profile, themeMode, applyTheme, updateUserLocal, logout } = useAuth();

  const phoneInputRef = useRef<HTMLInputElement | null>(null);
  const txInputRef = useRef<HTMLInputElement | null>(null);

  const [phoneDigits, setPhoneDigits] = useState('');
  const [phoneError, setPhoneError] = useState('');
  const [provider, setProvider] = useState<PaymentProvider | null>(null);
  const [launchedProvider, setLaunchedProvider] = useState<PaymentProvider | null>(null);
  const [transactionRef, setTransactionRef] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showResubmitForm, setShowResubmitForm] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [priceRevealed, setPriceRevealed] = useState(false);
  const [soraImgFailed, setSoraImgFailed] = useState(false);

  const platform = getDevicePlatform();
  const isDark =
    themeMode === 'dark' ||
    (themeMode === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const { data, refetch } = useQuery({
    queryKey: ['my-payments'],
    queryFn: () =>
      apiRequest<{
        user: AuthUser;
        config: PaymentConfig;
        payments: PaymentRecord[];
      }>('/api/payments/me'),
    refetchInterval: user?.paymentStatus === 'pending' ? 15000 : false,
  });

  useEffect(() => {
    if (data?.user) {
      updateUserLocal(data.user);
      if (data.user.hasPaidAccess) {
        toast.success('Paiement validé ! Bienvenue dans votre espace SORA.');
        navigate(profile ? '/app' : '/setup-space', { replace: true });
      }
    }
  }, [data?.user, navigate, profile, updateUserLocal]);

  const amountFcfa = data?.config?.amountFcfa ?? 15000;
  const merchantName = data?.config?.merchantName ?? 'SORA · Compte Marchand';
  const payments = data?.payments ?? [];
  const latestPayment = payments[0] ?? null;
  const currentStatus = data?.user?.paymentStatus ?? user?.paymentStatus ?? 'unpaid';

  const cleanLocalDigits = phoneDigits.replace(/\D/g, '');
  const isPhoneValid = cleanLocalDigits.length >= 8;
  const fullSenderPhone = `+221 ${phoneDigits.trim()}`;

  const handleLaunchProvider = (target: PaymentProvider) => {
    if (!isPhoneValid) {
      setPhoneError('Renseigne d’abord ton numéro de téléphone (ex. 77 123 45 67) avant de lancer l’application.');
      phoneInputRef.current?.focus();
      return;
    }

    setPhoneError('');
    setProvider(target);
    setLaunchedProvider(target);
    setPriceRevealed(true);

    const providerLabel = target === 'wave' ? 'Wave' : 'Orange Money';
    const launchUrl = getAppLaunchUrl(target, platform);

    if (platform === 'android' || platform === 'ios') {
      toast.success(`Ouverture de ${providerLabel} — Paiement sécurisé vers ${merchantName}...`);
      triggerNativeLink(launchUrl);
    } else {
      toast.success(
        `Ouvre ${providerLabel} sur ton téléphone pour régler ${amountFcfa.toLocaleString('fr-FR')} FCFA vers ${merchantName}.`
      );
    }

    setTimeout(() => {
      txInputRef.current?.focus();
    }, 350);
  };

  const handleCheckStatus = async () => {
    setCheckingStatus(true);
    try {
      const res = await refetch();
      const updatedUser = res.data?.user;
      if (updatedUser?.hasPaidAccess) {
        updateUserLocal(updatedUser);
        toast.success('Accès SORA activé ! Redirection...');
        navigate(profile ? '/app' : '/setup-space', { replace: true });
      } else if (updatedUser?.paymentStatus === 'rejected') {
        toast.error('Votre dernier versement a été refusé. Consultez le motif ci-dessous.');
      } else {
        toast.info('Votre paiement est toujours en cours de vérification.');
      }
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPhoneValid) {
      setPhoneError('Veuillez renseigner votre numéro de téléphone.');
      phoneInputRef.current?.focus();
      return;
    }
    if (!provider) {
      toast.error('Sélectionnez Wave ou Orange Money en cliquant sur le logo correspondant.');
      return;
    }
    if (transactionRef.trim().length < 4) {
      toast.error('Veuillez saisir la référence / ID de transaction reçue.');
      txInputRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<{ payment: PaymentRecord; user: AuthUser; payments: PaymentRecord[] }>(
        '/api/payments/submit',
        {
          method: 'POST',
          body: JSON.stringify({
            provider,
            sender_phone: fullSenderPhone,
            payer_name: `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim(),
            transaction_ref: transactionRef.trim(),
          }),
        }
      );
      updateUserLocal(res.user);
      setTransactionRef('');
      setShowResubmitForm(false);
      await qc.invalidateQueries({ queryKey: ['my-payments'] });
      toast.success('Versement transmis ! L’administrateur va valider votre accès.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Impossible d’enregistrer le versement.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    toast.success('Déconnexion effectuée.');
    navigate('/');
  };

  const isPendingView = currentStatus === 'pending' && !showResubmitForm && Boolean(latestPayment);

  return (
    <div className="flex min-h-dvh flex-col bg-[#F4F6FB] text-slate-900 dark:bg-[#070C17] dark:text-slate-100">
      {/* Compact Executive Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0B1222]/90">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
          <Link to="/" className="shrink-0">
            <SoraLogo size="md" />
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden text-xs text-slate-500 dark:text-slate-400 md:inline">
              {user?.firstName} {user?.lastName} · {user?.email}
            </span>
            <button
              type="button"
              onClick={() => applyTheme(isDark ? 'light' : 'dark')}
              aria-label="Changer le thème"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <Button variant="outline" size="sm" onClick={handleLogout}>
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Déconnexion</span>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Centered FinTech Checkout Stage */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-3.5 py-6 sm:px-6 sm:py-10">
        <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-sm dark:border-slate-800 dark:bg-[#0D1526]">
          <div className="grid lg:grid-cols-12">
            {/* LEFT PANE: Luxury Executive SORA Pass, Sora Portrait & Interactive Price Vault */}
            <aside className="relative flex flex-col justify-between overflow-hidden bg-[#060E20] p-6 text-white sm:p-8 lg:col-span-5 lg:p-8">
              {/* Architectural ambient lighting & hairline top edge */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-[radial-gradient(115%_75%_at_100%_0%,rgba(37,99,235,0.28)_0%,rgba(14,165,233,0.09)_38%,transparent_72%),radial-gradient(90%_65%_at_0%_100%,rgba(245,158,11,0.13)_0%,transparent_65%)]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-[0.07] bg-[linear-gradient(to_right,rgba(255,255,255,0.6)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.6)_1px,transparent_1px)] bg-[size:36px_36px] [mask-image:radial-gradient(ellipse_85%_75%_at_50%_20%,#000_10%,transparent_80%)]"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-400/55 to-transparent"
              />

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                className="relative z-10"
              >
                {/* Top Editorial Meta Row */}
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="font-medium tracking-wide text-sky-300/95">Pass Intégral SORA</span>
                  <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-300/90">
                    <Lock className="h-3 w-3 text-sky-400" />
                    Paiement sécurisé
                  </span>
                </div>

                {/* Sora Ambassador Studio Portrait & Striking Payment Invitation */}
                <div className="relative mt-4 overflow-hidden rounded-2xl border border-white/12 bg-gradient-to-br from-[#0F244D]/90 via-[#0A1836]/95 to-[#060E20] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-amber-400/15 blur-2xl"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-10 -left-8 h-32 w-32 rounded-full bg-blue-500/20 blur-2xl"
                  />

                  <div className="relative flex flex-col items-center gap-3.5 text-center min-[420px]:flex-row min-[420px]:items-center min-[420px]:text-left sm:gap-4">
                    {/* Luminous Circular Studio Portrait Pedestal */}
                    <div className="relative h-22 w-22 shrink-0 sm:h-24 sm:w-24">
                      <div
                        aria-hidden="true"
                        className="absolute -inset-1 rounded-full bg-gradient-to-tr from-blue-500/60 via-sky-300/50 to-amber-300/70 opacity-80 blur-[2px]"
                      />
                      <div className="relative flex h-full w-full items-end justify-center overflow-hidden rounded-full border border-white/25 bg-[radial-gradient(circle_at_35%_22%,#2563EB_0%,#0F274F_58%,#060E20_100%)] shadow-lg">
                        {!soraImgFailed ? (
                          <motion.img
                            src="/assets/sora_profile_cutout.png"
                            alt="Sora, ambassadrice de la plateforme universitaire SORA"
                            referrerPolicy="no-referrer"
                            onError={() => setSoraImgFailed(true)}
                            animate={{ y: [0, -2.5, 0] }}
                            transition={{ duration: 4.8, repeat: Infinity, ease: 'easeInOut' }}
                            className="h-[108%] w-[108%] max-w-none translate-y-1 object-contain object-bottom drop-shadow-[0_10px_14px_rgba(6,14,32,0.55)]"
                          />
                        ) : (
                          <span className="m-auto font-display text-sm font-bold text-white">SORA</span>
                        )}
                      </div>
                    </div>

                    {/* Striking Editorial Copy */}
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold tracking-wide text-amber-300/95">
                        Sora · Votre alliée académique
                      </p>
                      <h1 className="mt-1 font-display text-[17px] font-bold leading-[1.22] tracking-tight text-balance text-white sm:text-[18px]">
                        « Investis aujourd’hui dans ton excellence universitaire. »
                      </h1>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-300/90">
                        Active ton espace maintenant et transforme chaque semestre en réussite durable.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Splendid Interactive Price Vault (Temporarily Masked until Unlocked) */}
                <div className="mt-4">
                  <AnimatePresence mode="wait" initial={false}>
                    {!priceRevealed ? (
                      <motion.button
                        key="locked-vault"
                        type="button"
                        onClick={() => setPriceRevealed(true)}
                        aria-expanded={false}
                        initial={{ opacity: 0, scale: 0.98 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 1.03, filter: 'blur(6px)' }}
                        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                        className="group relative block w-full overflow-hidden rounded-2xl border border-amber-300/30 bg-gradient-to-br from-[#0E1E3F]/95 via-[#09152E]/95 to-[#060E20] px-4 py-4 text-left shadow-[0_14px_34px_-16px_rgba(2,6,23,0.9),inset_0_1px_0_rgba(255,255,255,0.12)] transition-colors hover:border-amber-300/55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70 sm:px-5 cursor-pointer"
                      >
                        {/* Blurred Ghosted Price Silhouette Behind Frosted Glass */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 opacity-25 blur-[9px] select-none"
                        >
                          <span className="font-mono text-4xl font-bold tracking-tight tabular-nums text-white">
                            {amountFcfa.toLocaleString('fr-FR')}
                          </span>
                          <span className="font-mono text-sm font-semibold text-sky-300">FCFA</span>
                        </div>

                        {/* Frosted Glass Backdrop Veil */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-[#060E20]/50 backdrop-blur-[5px] transition-colors group-hover:bg-[#060E20]/38"
                        />

                        {/* Sweeping Metallic Light Reflection Across the Vault Glass */}
                        <motion.div
                          aria-hidden="true"
                          animate={{ x: ['-130%', '220%'] }}
                          transition={{ duration: 3.4, repeat: Infinity, repeatDelay: 2.2, ease: 'easeInOut' }}
                          className="pointer-events-none absolute inset-y-0 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-amber-200/18 to-transparent"
                        />

                        {/* Interactive Frosted Seal Content (Normal Flow — Zero Clipping on Any Screen) */}
                        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-300/25 via-amber-400/15 to-sky-400/20 text-amber-200 ring-1 ring-amber-300/40 transition-transform duration-200 group-hover:scale-105">
                              <LockKeyhole className="h-5 w-5" />
                            </span>
                            <div className="min-w-0">
                              <p className="font-display text-sm font-bold tracking-tight text-white">
                                Tarif d’activation masqué
                              </p>
                              <p className="mt-0.5 text-[11px] leading-snug text-slate-300/90">
                                Clique pour déverrouiller ton accès unique
                              </p>
                            </div>
                          </div>

                          <span className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-amber-400 px-3.5 text-xs font-bold text-[#060E20] shadow-sm transition-transform duration-200 group-hover:translate-x-0.5 whitespace-nowrap">
                            <KeyRound className="h-3.5 w-3.5" />
                            Déverrouiller
                          </span>
                        </div>
                      </motion.button>
                    ) : (
                      <motion.div
                        key="unlocked-price"
                        initial={{ opacity: 0, scale: 0.96, filter: 'blur(8px)' }}
                        animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                        exit={{ opacity: 0, scale: 0.98 }}
                        transition={{ duration: 0.34, ease: [0.16, 1, 0.3, 1] }}
                        className="relative overflow-hidden rounded-2xl border border-sky-400/30 bg-gradient-to-b from-white/[0.09] to-white/[0.03] px-5 py-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] backdrop-blur-sm"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-300/95">
                              <Unlock className="h-3 w-3" />
                              <span>Tarif déverrouillé</span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                              <span className="font-mono text-4xl font-bold tracking-tight tabular-nums text-white sm:text-[2.5rem]">
                                {amountFcfa.toLocaleString('fr-FR')}
                              </span>
                              <span className="font-mono text-sm font-semibold tracking-wider text-sky-300">
                                FCFA
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setPriceRevealed(false)}
                            aria-label="Masquer le montant"
                            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 text-[11px] font-medium text-slate-300 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
                          >
                            <EyeOff className="h-3.5 w-3.5" />
                            <span>Masquer</span>
                          </button>
                        </div>

                        <p className="mt-1.5 text-xs text-slate-300/85">
                          Versement unique · Accès illimité à toutes les fonctionnalités
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Executive Verified Merchant Card */}
                <div className="mt-4 rounded-2xl border border-white/12 bg-white/[0.04] p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500/30 to-sky-400/20 text-sky-300 ring-1 ring-sky-400/30">
                        <BadgeCheck className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[11px] font-medium text-sky-300/80">Bénéficiaire vérifié</p>
                        <p className="truncate font-display text-sm font-bold tracking-tight text-white sm:text-[15px]">
                          {merchantName}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center -space-x-1.5" aria-label="Wave et Orange Money acceptés">
                      <WaveMark className="h-7 w-7 rounded-lg ring-2 ring-[#060E20]" />
                      <OrangeMoneyMark className="h-7 w-7 rounded-lg ring-2 ring-[#060E20]" />
                    </div>
                  </div>
                  <p className="mt-2.5 border-t border-white/[0.07] pt-2.5 text-[11px] text-slate-400">
                    Encaissement officiel · Wave & Orange Money · Sénégal
                  </p>
                </div>

                {/* Structured Editorial Benefits */}
                <ul className="mt-5 divide-y divide-white/[0.07]">
                  {INCLUDED_BENEFITS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.title} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-sky-300">
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-[13px] font-semibold tracking-tight text-white">{item.title}</p>
                          <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{item.desc}</p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </motion.div>

              {/* Quiet Verified Assurance Footer */}
              <div className="relative z-10 mt-6 flex items-center gap-2.5 border-t border-white/10 pt-4 text-[11px] leading-relaxed text-slate-400">
                <ShieldCheck className="h-4 w-4 shrink-0 text-sky-400" />
                <span>Validation rapide par l’administration SORA dès réception de votre référence.</span>
              </div>
            </aside>

            {/* RIGHT PANE: Streamlined Interactive Checkout or Pending Receipt */}
            <section className="p-5 sm:p-7 lg:col-span-7 lg:p-8">
              {isPendingView && latestPayment ? (
                <div className="flex h-full flex-col justify-between space-y-6">
                  <div>
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
                        <Clock className="h-5 w-5" />
                      </div>
                      <div>
                        <h2 className="font-display text-lg font-bold text-[#0B162C] dark:text-white">
                          Vérification en cours
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Votre preuve de paiement a été transmise. Votre compte s’ouvrira dès validation.
                        </p>
                      </div>
                    </div>

                    <div className="mt-6 divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 text-xs dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/40">
                      <div className="flex items-center justify-between gap-3 py-3.5">
                        <span className="text-slate-500">Opérateur</span>
                        <span className="inline-flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                          {latestPayment.provider === 'wave' ? (
                            <WaveMark className="h-5 w-5" />
                          ) : (
                            <OrangeMoneyMark className="h-5 w-5" />
                          )}
                          {latestPayment.provider === 'wave' ? 'Wave' : 'Orange Money'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 py-3.5">
                        <span className="text-slate-500">Montant</span>
                        <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                          {latestPayment.amount_fcfa.toLocaleString('fr-FR')} FCFA
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 py-3.5">
                        <span className="text-slate-500">Votre numéro</span>
                        <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                          {latestPayment.sender_phone}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 py-3.5">
                        <span className="text-slate-500">Référence transaction</span>
                        <span className="break-all font-mono font-semibold text-accent">
                          {latestPayment.transaction_ref}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-3 py-3.5">
                        <span className="text-slate-500">Date d’envoi</span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {formatDateTime(latestPayment.created_at)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5 sm:flex-row">
                    <Button
                      variant="primary"
                      size="lg"
                      onClick={handleCheckStatus}
                      disabled={checkingStatus}
                      className="w-full sm:flex-1"
                    >
                      <RefreshCw className={`h-4 w-4 ${checkingStatus ? 'animate-spin' : ''}`} />
                      {checkingStatus ? 'Vérification...' : 'Actualiser le statut'}
                    </Button>
                    <Button
                      variant="outline"
                      size="lg"
                      onClick={() => {
                        setProvider(latestPayment.provider);
                        setPhoneDigits(formatSenegalPhoneInput(latestPayment.sender_phone));
                        setShowResubmitForm(true);
                      }}
                      className="w-full sm:w-auto"
                    >
                      Corriger
                    </Button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-6">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-bold text-[#0B162C] dark:text-white">
                        Payer avec Wave ou Orange Money
                      </h2>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        Saisis ton numéro puis clique sur le logo de ton application pour effectuer le versement.
                      </p>
                    </div>
                    {showResubmitForm && currentStatus === 'pending' && (
                      <button
                        type="button"
                        onClick={() => setShowResubmitForm(false)}
                        className="shrink-0 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                      >
                        Retour
                      </button>
                    )}
                  </div>

                  {currentStatus === 'rejected' && latestPayment && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/80 p-3.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                      <div>
                        <p className="font-semibold">
                          Soumission précédente non validée ({latestPayment.transaction_ref})
                        </p>
                        <p className="mt-0.5">
                          {latestPayment.admin_note ||
                            'Vérifie le montant (15 000 FCFA) et la référence de ta transaction avant de soumettre à nouveau.'}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* STEP 1: User Phone Number */}
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label
                        htmlFor="checkout-phone"
                        className="text-xs font-semibold text-[#0B162C] dark:text-slate-200"
                      >
                        1. Ton numéro de téléphone
                      </label>
                      {isPhoneValid && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          <Check className="h-3 w-3" /> Prêt
                        </span>
                      )}
                    </div>
                    <div
                      className={`flex items-center overflow-hidden rounded-xl border bg-white transition-colors focus-within:ring-2 focus-within:ring-blue-500/20 dark:bg-[#090F1D] ${
                        phoneError
                          ? 'border-red-400 focus-within:border-red-500'
                          : 'border-slate-200 focus-within:border-blue-500 dark:border-slate-700'
                      }`}
                    >
                      <span className="flex h-12 shrink-0 items-center gap-1.5 border-r border-slate-200 bg-slate-50 px-3.5 font-mono text-sm font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-200">
                        <span aria-hidden="true" className="inline-flex h-3.5 w-5 overflow-hidden rounded-[2px]">
                          <span className="w-1/3 bg-[#00853F]" />
                          <span className="w-1/3 bg-[#FDEF42]" />
                          <span className="w-1/3 bg-[#E31B23]" />
                        </span>
                        +221
                      </span>
                      <input
                        ref={phoneInputRef}
                        id="checkout-phone"
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel-national"
                        value={phoneDigits}
                        onChange={(e) => {
                          setPhoneDigits(formatSenegalPhoneInput(e.target.value));
                          if (phoneError) setPhoneError('');
                        }}
                        placeholder="77 123 45 67"
                        className="h-12 w-full min-w-0 bg-transparent px-3.5 font-mono text-base font-medium tracking-wide text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-white"
                      />
                    </div>
                    {phoneError ? (
                      <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">{phoneError}</p>
                    ) : (
                      <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Numéro Wave ou Orange Money depuis lequel tu effectues le transfert.
                      </p>
                    )}
                  </div>

                  {/* STEP 2: Clickable Wave & Orange Money App Launch Cards */}
                  <div>
                    <p className="mb-2 text-xs font-semibold text-[#0B162C] dark:text-slate-200">
                      2. Clique sur le logo pour ouvrir l’application
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      {/* Wave App Launcher Card */}
                      <button
                        type="button"
                        onClick={() => handleLaunchProvider('wave')}
                        className={`group relative flex flex-col items-center justify-center rounded-2xl border p-4 text-center transition-all cursor-pointer active:scale-[0.98] sm:p-5 ${
                          provider === 'wave'
                            ? 'border-[#1DC4FF] bg-[#1DC4FF]/[0.08] ring-2 ring-[#1DC4FF]/30 dark:bg-[#1DC4FF]/[0.12]'
                            : 'border-slate-200 bg-slate-50/60 hover:border-[#1DC4FF]/70 hover:bg-[#1DC4FF]/[0.04] dark:border-slate-800 dark:bg-slate-900/40 dark:hover:border-[#1DC4FF]/60'
                        }`}
                      >
                        <WaveMark className="h-14 w-14 transition-transform duration-200 group-hover:scale-105 sm:h-16 sm:w-16" />
                        <span className="mt-3 font-display text-sm font-bold text-[#0B162C] dark:text-white">
                          Wave
                        </span>
                        <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 dark:text-sky-400">
                          Ouvrir Wave
                          <ArrowUpRight className="h-3 w-3" />
                        </span>
                      </button>

                      {/* Orange Money App Launcher Card */}
                      <button
                        type="button"
                        onClick={() => handleLaunchProvider('orange_money')}
                        className={`group relative flex flex-col items-center justify-center rounded-2xl border p-4 text-center transition-all cursor-pointer active:scale-[0.98] sm:p-5 ${
                          provider === 'orange_money'
                            ? 'border-[#FF7900] bg-[#FF7900]/[0.08] ring-2 ring-[#FF7900]/30 dark:bg-[#FF7900]/[0.12]'
                            : 'border-slate-200 bg-slate-50/60 hover:border-[#FF7900]/70 hover:bg-[#FF7900]/[0.04] dark:border-slate-800 dark:bg-slate-900/40 dark:hover:border-[#FF7900]/60'
                        }`}
                      >
                        <OrangeMoneyMark className="h-14 w-14 transition-transform duration-200 group-hover:scale-105 sm:h-16 sm:w-16" />
                        <span className="mt-3 font-display text-sm font-bold text-[#0B162C] dark:text-white">
                          Orange Money
                        </span>
                        <span className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-medium text-orange-600 dark:text-orange-400">
                          Ouvrir Max it
                          <ArrowUpRight className="h-3 w-3" />
                        </span>
                      </button>
                    </div>

                    {/* Smart Contextual App-Launch Bar */}
                    {launchedProvider && (
                      <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900/50">
                        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex items-start gap-2.5">
                            <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                            <div className="min-w-0 text-slate-600 dark:text-slate-300">
                              <p className="font-semibold text-[#0B162C] dark:text-white">
                                {launchedProvider === 'wave' ? 'Transfert Wave prêt' : 'Transfert Orange Money prêt'}
                              </p>
                              <p className="mt-0.5 leading-relaxed">
                                Règlement de{' '}
                                <strong className="font-mono tabular-nums text-[#0B162C] dark:text-white">
                                  {amountFcfa.toLocaleString('fr-FR')} FCFA
                                </strong>{' '}
                                vers{' '}
                                <strong className="text-[#0B162C] dark:text-white">{merchantName}</strong>.
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <a
                              href={getAppLaunchUrl(launchedProvider, platform)}
                              target={platform === 'desktop' ? '_blank' : undefined}
                              rel="noopener noreferrer"
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-[#0B162C] hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:hover:bg-slate-700"
                            >
                              <ExternalLink className="h-3 w-3" />
                              Relancer
                            </a>
                            {launchedProvider === 'orange_money' && (
                              <a
                                href="tel:*144%23"
                                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#FF7900] px-2.5 font-mono text-[11px] font-semibold text-white hover:bg-[#e56d00]"
                              >
                                <Phone className="h-3 w-3" />
                                *144#
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* STEP 3: Transaction Reference & Final Confirmation */}
                  <div className="border-t border-slate-100 pt-5 dark:border-slate-800">
                    <label
                      htmlFor="checkout-tx-ref"
                      className="mb-1.5 block text-xs font-semibold text-[#0B162C] dark:text-slate-200"
                    >
                      3. Référence de transaction reçue
                    </label>
                    <Input
                      ref={txInputRef}
                      id="checkout-tx-ref"
                      required
                      value={transactionRef}
                      onChange={(e) => setTransactionRef(e.target.value)}
                      placeholder={
                        provider === 'orange_money'
                          ? 'Ex. MP241212.1420.A12345'
                          : 'Ex. T_WAVE_9482710'
                      }
                      className="h-12 font-mono uppercase"
                    />
                    <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                      Après le transfert dans {provider === 'orange_money' ? 'Orange Money' : 'Wave'}, colle ici l’identifiant du reçu puis valide.
                    </p>

                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      className="mt-4 h-12 w-full text-sm font-semibold"
                      disabled={submitting}
                    >
                      {submitting
                        ? 'Enregistrement en cours...'
                        : priceRevealed
                          ? `Valider mon versement · ${amountFcfa.toLocaleString('fr-FR')} FCFA`
                          : 'Valider mon versement'}
                      <ArrowRight className="h-4 w-4" />
                    </Button>
                  </div>
                </form>
              )}
            </section>
          </div>
        </div>

        {/* Quiet Previous Submissions Bar (only shown if history exists) */}
        {payments.length > 0 && (
          <div className="mt-5 rounded-2xl border border-slate-200/80 bg-white px-5 py-4 dark:border-slate-800 dark:bg-[#0D1526]">
            <p className="text-xs font-semibold text-[#0B162C] dark:text-white">
              Historique de mes versements ({payments.length})
            </p>
            <ul className="mt-2 divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {payments.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {p.provider === 'wave' ? (
                      <WaveMark className="h-6 w-6 shrink-0" />
                    ) : (
                      <OrangeMoneyMark className="h-6 w-6 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-accent">{p.transaction_ref}</span>
                      <span className="mx-1.5 text-slate-300 dark:text-slate-700">·</span>
                      <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                        {p.sender_phone}
                      </span>
                      <span className="mx-1.5 text-slate-300 dark:text-slate-700">·</span>
                      <span className="font-mono tabular-nums text-slate-400">{formatDateTime(p.created_at)}</span>
                    </div>
                  </div>
                  <span
                    className={`font-medium ${
                      p.status === 'approved'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : p.status === 'pending'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {p.status === 'approved' ? 'Validé' : p.status === 'pending' ? 'En attente' : 'Refusé'}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </main>
    </div>
  );
}
