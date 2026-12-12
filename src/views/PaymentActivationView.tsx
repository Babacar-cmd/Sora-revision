import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileText,
  FolderKanban,
  LogOut,
  Moon,
  NotebookPen,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError } from '../models/apiClient';
import { useAuth } from '../controllers/AuthController';
import { formatDateTime } from '../lib/utils';
import type { AuthUser, PaymentConfig, PaymentProvider, PaymentRecord } from '../models/sora';
import { Button, FieldLabel, Input, SoraLogo } from './components/ui/primitives';

export function WaveMark({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} fill="none" aria-hidden="true">
      <rect width="40" height="40" rx="11" fill="#1DC4FF" />
      <path
        d="M9 22.5C11.2 18.8 13.8 17 16.5 17C19.8 17 20.5 23 23.8 23C26.4 23 28.6 20.8 31 17.5"
        stroke="#08243E"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="29.2" cy="12.8" r="2.2" fill="#FFFFFF" />
    </svg>
  );
}

export function OrangeMoneyMark({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} fill="none" aria-hidden="true">
      <rect width="40" height="40" rx="11" fill="#111111" />
      <path d="M11 16H26.5M26.5 16L22.5 12M26.5 16L22.5 20" stroke="#FF6600" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M29 24.5H13.5M13.5 24.5L17.5 20.5M13.5 24.5L17.5 28.5" stroke="#FFFFFF" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const INCLUDED_FEATURES = [
  { icon: FolderKanban, label: 'Organisation complète (Années, Semestres, UE, Matières)' },
  { icon: NotebookPen, label: 'Éditeur de notes enrichies avec sauvegarde hors connexion' },
  { icon: FileText, label: 'Stockage privé de documents PDF, cours, vidéos et liens' },
  { icon: Search, label: 'Recherche globale instantanée et favoris personnalisés' },
];

export function PaymentActivationPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user, profile, themeMode, applyTheme, updateUserLocal, logout } = useAuth();

  const [provider, setProvider] = useState<PaymentProvider>('wave');
  const [senderPhone, setSenderPhone] = useState('');
  const [payerName, setPayerName] = useState(() => (user ? `${user.firstName} ${user.lastName}` : ''));
  const [transactionRef, setTransactionRef] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showResubmitForm, setShowResubmitForm] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);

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
        toast.success('Votre paiement a été validé ! Bienvenue sur SORA.');
        navigate(profile ? '/app' : '/setup-space', { replace: true });
      }
    }
  }, [data?.user, navigate, profile, updateUserLocal]);

  const amountFcfa = data?.config?.amountFcfa ?? 15000;
  const recipientPhone = data?.config?.recipientPhone ?? '+221 78 454 47 15';
  const payments = data?.payments ?? [];
  const latestPayment = payments[0] ?? null;
  const currentStatus = data?.user?.paymentStatus ?? user?.paymentStatus ?? 'unpaid';

  const handleCopyPhone = async () => {
    try {
      await navigator.clipboard.writeText(recipientPhone);
      setCopiedPhone(true);
      toast.success(`Numéro ${recipientPhone} copié.`);
      setTimeout(() => setCopiedPhone(false), 2200);
    } catch {
      toast.info(`Numéro de destination : ${recipientPhone}`);
    }
  };

  const handleCheckStatus = async () => {
    setCheckingStatus(true);
    try {
      const res = await refetch();
      const updatedUser = res.data?.user;
      if (updatedUser?.hasPaidAccess) {
        updateUserLocal(updatedUser);
        toast.success('Paiement validé ! Redirection vers votre espace...');
        navigate(profile ? '/app' : '/setup-space', { replace: true });
      } else if (updatedUser?.paymentStatus === 'rejected') {
        toast.error('Votre dernier versement a été refusé. Consultez le motif ci-dessous.');
      } else {
        toast.info('Votre versement est toujours en cours de vérification par l’administrateur.');
      }
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!senderPhone.trim() || !transactionRef.trim()) {
      toast.error('Veuillez renseigner votre numéro expéditeur et la référence de transaction.');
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
            sender_phone: senderPhone.trim(),
            payer_name: payerName.trim() || `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim(),
            transaction_ref: transactionRef.trim(),
          }),
        }
      );
      updateUserLocal(res.user);
      setTransactionRef('');
      setShowResubmitForm(false);
      await qc.invalidateQueries({ queryKey: ['my-payments'] });
      toast.success('Preuve de versement enregistrée ! L’administrateur va valider votre accès.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Impossible d’enregistrer le versement.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    toast.success('Vous êtes déconnecté.');
    navigate('/');
  };

  const showForm = currentStatus === 'unpaid' || currentStatus === 'rejected' || showResubmitForm;

  return (
    <div className="min-h-dvh bg-[#F6F8FC] text-slate-900 dark:bg-[#090F1D] dark:text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-[#0D1526]/95">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6 lg:px-8">
          <Link to="/" className="shrink-0">
            <SoraLogo size="md" />
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => applyTheme(isDark ? 'light' : 'dark')}
              aria-label="Changer le thème"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <span className="hidden text-xs text-slate-500 dark:text-slate-400 md:inline">
              {user?.firstName} {user?.lastName} · {user?.email}
            </span>
            <Button variant="outline" size="sm" onClick={handleLogout}>
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Déconnexion</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-10 lg:px-8">
        {/* Page Heading */}
        <div className="mb-7 border-b border-slate-200 pb-6 dark:border-slate-800">
          <p className="text-xs font-medium text-accent">
            Activation du compte · Wave & Orange Money
          </p>
          <div className="mt-1.5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-[#0B162C] dark:text-white sm:text-3xl">
                Active ton accès complet à SORA
              </h1>
              <p className="mt-1.5 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
                Pour débloquer toutes les fonctionnalités de SORA, effectue un versement de{' '}
                <strong className="font-mono tabular-nums text-[#0B162C] dark:text-white">
                  {amountFcfa.toLocaleString('fr-FR')} FCFA
                </strong>{' '}
                via Wave ou Orange Money au numéro officiel ci-dessous, puis soumets ta référence de transaction.
              </p>
            </div>
            <div className="shrink-0 text-left sm:text-right">
              <p className="text-xs text-slate-500 dark:text-slate-400">Montant requis</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-[#0B162C] dark:text-white sm:text-3xl">
                {amountFcfa.toLocaleString('fr-FR')} <span className="text-sm font-semibold text-accent">FCFA</span>
              </p>
            </div>
          </div>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-12">
          {/* Left Column: Payment Instructions & Recipient */}
          <section className="min-w-0 space-y-6 lg:col-span-6">
            {/* Method selector */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1526]">
              <h2 className="font-display text-base font-semibold text-[#0B162C] dark:text-white">
                01. Choisis ton moyen de paiement
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Sélectionne Wave ou Orange Money pour afficher les instructions adaptées.
              </p>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setProvider('wave')}
                  className={`flex items-center gap-3.5 rounded-xl border p-4 text-left transition-all cursor-pointer ${
                    provider === 'wave'
                      ? 'border-sky-500 bg-sky-50/70 ring-1 ring-sky-500/30 dark:border-sky-400 dark:bg-sky-950/30'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#0B1324] dark:hover:border-slate-700'
                  }`}
                >
                  <WaveMark className="h-10 w-10 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0B162C] dark:text-white">Wave</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Transfert mobile Sénégal</p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setProvider('orange_money')}
                  className={`flex items-center gap-3.5 rounded-xl border p-4 text-left transition-all cursor-pointer ${
                    provider === 'orange_money'
                      ? 'border-orange-500 bg-orange-50/70 ring-1 ring-orange-500/30 dark:border-orange-400 dark:bg-orange-950/30'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#0B1324] dark:hover:border-slate-700'
                  }`}
                >
                  <OrangeMoneyMark className="h-10 w-10 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#0B162C] dark:text-white">Orange Money</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">Max it ou #144#</p>
                  </div>
                </button>
              </div>

              {/* Official Destination Number */}
              <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-900/50">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Numéro de destination du versement ({provider === 'wave' ? 'Wave' : 'Orange Money'})
                    </p>
                    <p className="mt-1 font-mono text-xl font-bold tracking-tight tabular-nums text-[#0B162C] dark:text-white sm:text-2xl">
                      {recipientPhone}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Montant exact :{' '}
                      <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {amountFcfa.toLocaleString('fr-FR')} FCFA
                      </span>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="navy" size="sm" onClick={handleCopyPhone} className="w-full sm:w-auto">
                      {copiedPhone ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedPhone ? 'Copié' : 'Copier le numéro'}
                    </Button>
                    <a
                      href={`tel:${recipientPhone.replace(/\s+/g, '')}`}
                      className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 sm:hidden"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      Composer
                    </a>
                  </div>
                </div>
              </div>

              {/* Clear 3-Step Guide */}
              <ol className="mt-5 space-y-3 border-t border-slate-100 pt-5 text-xs leading-relaxed text-slate-600 dark:border-slate-800 dark:text-slate-300">
                <li className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0B162C] font-mono text-[11px] font-semibold text-white dark:bg-blue-600">
                    1
                  </span>
                  <span>
                    {provider === 'wave' ? (
                      <>
                        Ouvre ton application <strong>Wave</strong> et sélectionne <strong>Envoyer</strong>.
                      </>
                    ) : (
                      <>
                        Ouvre <strong>Orange Money / Max it</strong> ou compose <strong>#144#</strong> sur ton téléphone.
                      </>
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0B162C] font-mono text-[11px] font-semibold text-white dark:bg-blue-600">
                    2
                  </span>
                  <span>
                    Transfère exactement{' '}
                    <strong className="font-mono tabular-nums text-[#0B162C] dark:text-white">
                      {amountFcfa.toLocaleString('fr-FR')} FCFA
                    </strong>{' '}
                    vers le{' '}
                    <strong className="font-mono tabular-nums text-[#0B162C] dark:text-white">{recipientPhone}</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#0B162C] font-mono text-[11px] font-semibold text-white dark:bg-blue-600">
                    3
                  </span>
                  <span>
                    Copie l’<strong>ID / Référence de transaction</strong> affiché sur ton reçu{' '}
                    {provider === 'wave' ? 'Wave' : 'Orange Money'} et valide le formulaire ci-contre.
                  </span>
                </li>
              </ol>
            </div>

            {/* Included features summary */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1526]">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-accent" />
                <h2 className="font-display text-sm font-semibold text-[#0B162C] dark:text-white">
                  Ce que ton activation débloque immédiatement
                </h2>
              </div>
              <ul className="mt-4 space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
                {INCLUDED_FEATURES.map((feat) => {
                  const Icon = feat.icon;
                  return (
                    <li key={feat.label} className="flex items-start gap-2.5">
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
                      <span>{feat.label}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>

          {/* Right Column: Confirmation Form or Status Tracker */}
          <section className="min-w-0 space-y-6 lg:col-span-6">
            {currentStatus === 'pending' && !showResubmitForm && latestPayment ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1526]">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
                    <Clock className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-semibold text-[#0B162C] dark:text-white">
                      Versement en attente de validation
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      Ta preuve de paiement a bien été transmise à l’administrateur SORA. Dès validation, ton accès sera automatiquement débloqué.
                    </p>
                  </div>
                </div>

                <dl className="mt-5 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50/70 px-4 text-xs dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/40">
                  <div className="flex items-center justify-between gap-3 py-3">
                    <dt className="text-slate-500">Moyen utilisé</dt>
                    <dd className="font-semibold text-slate-900 dark:text-white">
                      {latestPayment.provider === 'wave' ? 'Wave' : 'Orange Money'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-3">
                    <dt className="text-slate-500">Montant</dt>
                    <dd className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {latestPayment.amount_fcfa.toLocaleString('fr-FR')} FCFA
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-3">
                    <dt className="text-slate-500">Numéro destinataire</dt>
                    <dd className="font-mono tabular-nums text-slate-900 dark:text-white">{latestPayment.recipient_phone}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-3">
                    <dt className="text-slate-500">Numéro expéditeur</dt>
                    <dd className="font-mono tabular-nums text-slate-900 dark:text-white">{latestPayment.sender_phone}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-3">
                    <dt className="text-slate-500">Référence transaction</dt>
                    <dd className="break-all font-mono font-semibold text-accent">{latestPayment.transaction_ref}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-3 py-3">
                    <dt className="text-slate-500">Soumis le</dt>
                    <dd className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {formatDateTime(latestPayment.created_at)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                  <Button
                    variant="primary"
                    size="md"
                    onClick={handleCheckStatus}
                    disabled={checkingStatus}
                    className="w-full sm:flex-1"
                  >
                    <RefreshCw className={`h-4 w-4 ${checkingStatus ? 'animate-spin' : ''}`} />
                    {checkingStatus ? 'Vérification...' : 'Vérifier mon activation'}
                  </Button>
                  <Button
                    variant="outline"
                    size="md"
                    onClick={() => setShowResubmitForm(true)}
                    className="w-full sm:w-auto"
                  >
                    Corriger la référence
                  </Button>
                </div>
              </div>
            ) : null}

            {showForm && (
              <form
                onSubmit={handleSubmit}
                className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1526]"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-base font-semibold text-[#0B162C] dark:text-white">
                    02. Confirme ton versement
                  </h2>
                  {showResubmitForm && currentStatus === 'pending' && (
                    <button
                      type="button"
                      onClick={() => setShowResubmitForm(false)}
                      className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                    >
                      Annuler
                    </button>
                  )}
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Saisis les informations exactes de ton transfert{' '}
                  <strong>{provider === 'wave' ? 'Wave' : 'Orange Money'}</strong> de{' '}
                  <strong className="font-mono tabular-nums">{amountFcfa.toLocaleString('fr-FR')} FCFA</strong> vers le{' '}
                  <strong className="font-mono tabular-nums">{recipientPhone}</strong>.
                </p>

                {currentStatus === 'rejected' && latestPayment && (
                  <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50/80 p-3.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                    <div>
                      <p className="font-semibold">Dernier versement non validé (Réf. {latestPayment.transaction_ref})</p>
                      <p className="mt-0.5">
                        {latestPayment.admin_note ||
                          'Vérifie le numéro de destination, le montant de 15 000 FCFA et la référence de transaction puis soumets à nouveau.'}
                      </p>
                    </div>
                  </div>
                )}

                <div className="mt-5 space-y-4">
                  <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900/40">
                    <span className="text-slate-500">Mode sélectionné</span>
                    <span className="font-semibold text-[#0B162C] dark:text-white">
                      {provider === 'wave' ? 'Wave' : 'Orange Money'} ·{' '}
                      <span className="font-mono tabular-nums">{amountFcfa.toLocaleString('fr-FR')} FCFA</span>
                    </span>
                  </div>

                  <div>
                    <FieldLabel htmlFor="pay-sender-phone">Ton numéro {provider === 'wave' ? 'Wave' : 'Orange Money'}</FieldLabel>
                    <Input
                      id="pay-sender-phone"
                      type="tel"
                      required
                      value={senderPhone}
                      onChange={(e) => setSenderPhone(e.target.value)}
                      placeholder="+221 77 123 45 67"
                      className="font-mono"
                    />
                  </div>

                  <div>
                    <FieldLabel htmlFor="pay-tx-ref">Référence / ID de transaction</FieldLabel>
                    <Input
                      id="pay-tx-ref"
                      required
                      value={transactionRef}
                      onChange={(e) => setTransactionRef(e.target.value)}
                      placeholder={provider === 'wave' ? 'Ex. T_WAVE_9482710' : 'Ex. MP241212.1420.A12345'}
                      className="font-mono uppercase"
                    />
                    <p className="mt-1 text-[11px] text-slate-400">
                      Visible dans le SMS de confirmation ou l’historique de ton application.
                    </p>
                  </div>

                  <div>
                    <FieldLabel htmlFor="pay-payer-name" optional>
                      Nom du titulaire du compte mobile
                    </FieldLabel>
                    <Input
                      id="pay-payer-name"
                      value={payerName}
                      onChange={(e) => setPayerName(e.target.value)}
                      placeholder="Prénom et nom de l’expéditeur"
                    />
                  </div>

                  <Button type="submit" variant="primary" size="lg" className="w-full" disabled={submitting}>
                    {submitting
                      ? 'Envoi en cours...'
                      : `Confirmer mon versement de ${amountFcfa.toLocaleString('fr-FR')} FCFA`}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </form>
            )}

            {/* Submission History */}
            {payments.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-[#0D1526]">
                <h3 className="font-display text-sm font-semibold text-[#0B162C] dark:text-white">
                  Historique de mes soumissions ({payments.length})
                </h3>
                <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
                  {payments.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-900 dark:text-white">
                          {p.provider === 'wave' ? 'Wave' : 'Orange Money'} ·{' '}
                          <span className="font-mono text-accent">{p.transaction_ref}</span>
                        </p>
                        <p className="mt-0.5 text-slate-500">
                          <span className="font-mono tabular-nums">{p.amount_fcfa.toLocaleString('fr-FR')} FCFA</span> ·{' '}
                          {formatDateTime(p.created_at)}
                        </p>
                        {p.admin_note && p.status === 'rejected' && (
                          <p className="mt-1 text-[11px] text-red-600 dark:text-red-400">Motif : {p.admin_note}</p>
                        )}
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          p.status === 'approved'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : p.status === 'pending'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {p.status === 'approved' && <CheckCircle2 className="h-3.5 w-3.5" />}
                        {p.status === 'pending' && <Clock className="h-3.5 w-3.5" />}
                        {p.status === 'rejected' && <AlertCircle className="h-3.5 w-3.5" />}
                        {p.status === 'approved' ? 'Validé' : p.status === 'pending' ? 'En attente' : 'Refusé'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
