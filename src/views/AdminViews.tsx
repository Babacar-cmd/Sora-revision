import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Flag,
  Lock,
  Megaphone,
  Search,
  Trash2,
  UserCheck,
  UserX,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError } from '../models/apiClient';
import { formatBytes, formatDateTime, formatShortDate } from '../lib/utils';
import type { ActivityLogItem, ApplicationSettings, PaymentConfig, PaymentRecord } from '../models/sora';
import { Button, ConfirmDialog, FieldLabel, Input, Modal, Select, SkeletonRows, Textarea } from './components/ui/primitives';
import { OrangeMoneyMark, WaveMark } from './PaymentActivationView';

// ======================= ADMIN OVERVIEW =======================
export function AdminOverviewPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () =>
      apiRequest<{
        summary: Record<string, number>;
        byInstitution: Array<{ institution: string; students: number }>;
        byLevel: Array<{ level: string; count: number }>;
        activityTrend: Array<{ day: string; events: number }>;
        storageByExt: Array<{ ext: string; files: number; bytes: number }>;
      }>('/api/admin/overview'),
  });

  if (isLoading) return <SkeletonRows count={5} />;

  const s = data?.summary || {};
  const kpis = [
    { label: 'Utilisateurs totaux', value: s.total_users ?? 0, sub: `${s.active_users ?? 0} actifs` },
    {
      label: 'Recettes validées',
      value: `${(s.total_revenue_fcfa ?? 0).toLocaleString('fr-FR')} F`,
      sub: `${s.approved_payments ?? 0} validé(s) · ${s.pending_payments ?? 0} en attente`,
    },
    { label: 'Étudiants', value: s.total_students ?? 0, sub: `${s.total_admins ?? 0} admin(s)` },
    { label: 'Établissements', value: s.total_institutions ?? 0, sub: 'Référencés' },
    { label: 'Semestres créés', value: s.total_semesters ?? 0, sub: `${s.total_units ?? 0} UE` },
    { label: 'Matières', value: s.total_subjects ?? 0, sub: `${s.total_notes ?? 0} notes` },
    { label: 'Documents stockés', value: s.total_documents ?? 0, sub: `${s.total_videos ?? 0} vidéos · ${s.total_links ?? 0} liens` },
    { label: 'Stockage cumulé', value: formatBytes(s.total_storage_bytes ?? 0), sub: 'Tous utilisateurs' },
  ];

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
        <p className="text-xs font-medium text-accent">Supervision de la plateforme SORA</p>
        <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-[#0B162C] dark:text-white">
          Tableau de bord administrateur
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Indicateurs agrégés et santé globale de la plateforme dans le strict respect de la confidentialité étudiante.
        </p>
      </div>

      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {kpis.map((k) => (
          <div
            key={k.label}
            className="min-w-0 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-5 dark:border-slate-800 dark:bg-[#0D1526]"
          >
            <p className="truncate text-xs font-medium text-slate-500">{k.label}</p>
            <p className="mt-1.5 font-mono text-xl font-semibold tabular-nums text-[#0B162C] dark:text-white sm:mt-2 sm:text-2xl">
              {k.value}
            </p>
            <p className="mt-1 truncate text-[11px] text-slate-400 sm:text-xs">{k.sub}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#0D1526]">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Activité récente (événements / jour)
          </h2>
          <div className="mt-4 h-56 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.activityTrend || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area type="monotone" dataKey="events" stroke="#2563EB" fill="#2563EB" fillOpacity={0.14} strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#0D1526]">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Répartition par établissement
          </h2>
          <div className="mt-4 h-56 sm:h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.byInstitution || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="institution" tick={{ fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="students" fill="#0B162C" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

// ======================= ADMIN PAYMENTS VALIDATION =======================
export function AdminPaymentsPage() {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [providerFilter, setProviderFilter] = useState<string>('');
  const [q, setQ] = useState('');
  const [rejectTarget, setRejectTarget] = useState<PaymentRecord | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-payments', statusFilter, providerFilter, q],
    queryFn: () =>
      apiRequest<{
        payments: PaymentRecord[];
        stats: Record<string, number>;
        config: PaymentConfig;
      }>(
        `/api/admin/payments?status=${encodeURIComponent(statusFilter)}&provider=${encodeURIComponent(providerFilter)}&q=${encodeURIComponent(q)}`
      ),
  });

  const handleReview = async (paymentId: number, decision: 'approved' | 'rejected', adminNote = '') => {
    setBusyId(paymentId);
    try {
      await apiRequest(`/api/admin/payments/${paymentId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, admin_note: adminNote }),
      });
      toast.success(
        decision === 'approved'
          ? 'Paiement validé ! L’accès SORA de l’utilisateur est maintenant actif.'
          : 'Paiement refusé et utilisateur notifié.'
      );
      setRejectTarget(null);
      setRejectReason('');
      qc.invalidateQueries({ queryKey: ['admin-payments'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      qc.invalidateQueries({ queryKey: ['admin-users'] });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Action impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const stats = data?.stats || {};
  const config = data?.config || { amountFcfa: 15000, recipientPhone: '+221 78 454 47 15' };
  const payments = data?.payments || [];

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
        <p className="text-xs font-medium text-accent">
          Tarif actif : {config.amountFcfa.toLocaleString('fr-FR')} FCFA · Numéro Wave & Orange Money : {config.recipientPhone}
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-[#0B162C] dark:text-white">
          Validation des paiements
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Vérifie les références Wave et Orange Money soumises par les étudiants pour activer leur accès SORA. Les administrateurs sont exemptés.
        </p>
      </div>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1526]">
          <p className="text-xs font-medium text-slate-500">En attente</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-amber-600 dark:text-amber-400">
            {stats.pending_count ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">À vérifier</p>
        </div>
        <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1526]">
          <p className="text-xs font-medium text-slate-500">Paiements validés</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {stats.approved_count ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {stats.wave_approved_count ?? 0} Wave · {stats.orange_approved_count ?? 0} Orange Money
          </p>
        </div>
        <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1526]">
          <p className="text-xs font-medium text-slate-500">Recettes totales</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#0B162C] dark:text-white">
            {(stats.total_revenue_fcfa ?? 0).toLocaleString('fr-FR')} <span className="text-xs font-normal text-slate-400">FCFA</span>
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Cumul des accès validés</p>
        </div>
        <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1526]">
          <p className="text-xs font-medium text-slate-500">Refusés</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-slate-700 dark:text-slate-300">
            {stats.rejected_count ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-400">Références rejetées</p>
        </div>
      </section>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-[#0D1526]">
          {[
            { value: '', label: 'Tous' },
            { value: 'pending', label: 'En attente' },
            { value: 'approved', label: 'Validés' },
            { value: 'rejected', label: 'Refusés' },
          ].map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setStatusFilter(tab.value)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === tab.value
                  ? 'bg-[#0B162C] text-white dark:bg-blue-600'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value)}
            className="w-full sm:w-40"
          >
            <option value="">Tous opérateurs</option>
            <option value="wave">Wave</option>
            <option value="orange_money">Orange Money</option>
          </Select>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Référence, numéro, e-mail..."
              className="pl-9"
            />
          </div>
        </div>
      </div>

      {isLoading ? (
        <SkeletonRows count={4} />
      ) : payments.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#0D1526]">
          Aucun versement ne correspond aux critères sélectionnés.
        </div>
      ) : (
        <>
          {/* Mobile / Tablet / Compact Laptop Card Grid */}
          <div className="grid gap-3 md:grid-cols-2 xl:hidden">
            {payments.map((p) => (
              <article
                key={p.id}
                className="flex flex-col justify-between gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-[#0D1526]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-slate-900 dark:text-white">
                      {p.user_first_name} {p.user_last_name}
                    </p>
                    <p className="truncate text-slate-500">{p.user_email}</p>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 font-medium whitespace-nowrap ${
                      p.status === 'approved'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : p.status === 'pending'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {p.status === 'approved' && <CheckCircle2 className="h-3.5 w-3.5" />}
                    {p.status === 'pending' && <Clock className="h-3.5 w-3.5" />}
                    {p.status === 'rejected' && <XCircle className="h-3.5 w-3.5" />}
                    {p.status === 'approved' ? 'Validé' : p.status === 'pending' ? 'En attente' : 'Refusé'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50/80 p-3 dark:bg-slate-900/40">
                  <div className="min-w-0">
                    <p className="text-[11px] text-slate-400">Opérateur</p>
                    <div className="mt-1 flex items-center gap-1.5">
                      {p.provider === 'wave' ? (
                        <WaveMark className="h-5 w-5 shrink-0" />
                      ) : (
                        <OrangeMoneyMark className="h-5 w-5 shrink-0" />
                      )}
                      <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                        {p.provider === 'wave' ? 'Wave' : 'Orange Money'}
                      </span>
                    </div>
                  </div>
                  <div className="min-w-0 text-right">
                    <p className="text-[11px] text-slate-400">Montant</p>
                    <p className="mt-1 font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                      {p.amount_fcfa.toLocaleString('fr-FR')} FCFA
                    </p>
                  </div>
                  <div className="col-span-2 min-w-0 border-t border-slate-200/70 pt-2 dark:border-slate-800">
                    <p className="break-all font-mono font-semibold text-accent">{p.transaction_ref}</p>
                    <p className="mt-0.5 font-mono text-slate-500 tabular-nums">
                      {p.sender_phone} {p.payer_name ? `· ${p.payer_name}` : ''}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-400 tabular-nums">
                      {formatDateTime(p.created_at)}
                    </p>
                    {p.admin_note && <p className="mt-1 text-[11px] text-slate-400">Note : {p.admin_note}</p>}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  {p.status === 'pending' ? (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busyId === p.id}
                        onClick={() => {
                          setRejectTarget(p);
                          setRejectReason('');
                        }}
                      >
                        <XCircle className="h-3.5 w-3.5 text-red-600" />
                        Refuser
                      </Button>
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={busyId === p.id}
                        onClick={() => handleReview(p.id, 'approved')}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Valider
                      </Button>
                    </>
                  ) : p.status === 'rejected' ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busyId === p.id}
                      onClick={() => handleReview(p.id, 'approved')}
                    >
                      Valider finalement
                    </Button>
                  ) : (
                    <span className="text-[11px] text-slate-400">
                      Validé le {p.reviewed_at ? formatShortDate(p.reviewed_at) : '—'}
                    </span>
                  )}
                </div>
              </article>
            ))}
          </div>

          {/* Wide Desktop Data Table */}
          <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1526] xl:block">
            <table className="w-full min-w-[960px] text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-slate-500 dark:border-slate-800 dark:bg-slate-900/40">
                <tr>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Étudiant</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Opérateur</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Expéditeur & Référence</th>
                  <th className="px-4 py-3 text-right font-medium whitespace-nowrap">Montant</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Date</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Statut</th>
                  <th className="px-4 py-3 text-right font-medium whitespace-nowrap">Décision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/30">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {p.user_first_name} {p.user_last_name}
                      </p>
                      <p className="max-w-[220px] truncate text-slate-500" title={p.user_email}>
                        {p.user_email}
                      </p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        {p.provider === 'wave' ? (
                          <WaveMark className="h-6 w-6 shrink-0" />
                        ) : (
                          <OrangeMoneyMark className="h-6 w-6 shrink-0" />
                        )}
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {p.provider === 'wave' ? 'Wave' : 'Orange Money'}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-mono font-semibold text-accent whitespace-nowrap">{p.transaction_ref}</p>
                      <p className="font-mono text-slate-500 tabular-nums whitespace-nowrap">
                        {p.sender_phone} {p.payer_name ? `· ${p.payer_name}` : ''}
                      </p>
                      {p.admin_note && <p className="mt-0.5 text-[11px] text-slate-400">Note : {p.admin_note}</p>}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                      {p.amount_fcfa.toLocaleString('fr-FR')} FCFA
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {formatDateTime(p.created_at)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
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
                        {p.status === 'rejected' && <XCircle className="h-3.5 w-3.5" />}
                        {p.status === 'approved' ? 'Validé' : p.status === 'pending' ? 'En attente' : 'Refusé'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {p.status === 'pending' ? (
                        <div className="inline-flex items-center gap-1.5">
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={busyId === p.id}
                            onClick={() => handleReview(p.id, 'approved')}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Valider
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busyId === p.id}
                            onClick={() => {
                              setRejectTarget(p);
                              setRejectReason('');
                            }}
                          >
                            <XCircle className="h-3.5 w-3.5 text-red-600" />
                            Refuser
                          </Button>
                        </div>
                      ) : p.status === 'rejected' ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busyId === p.id}
                          onClick={() => handleReview(p.id, 'approved')}
                        >
                          Valider finalement
                        </Button>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {p.reviewed_at ? formatShortDate(p.reviewed_at) : 'Actif'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title="Refuser ce versement"
        description={
          rejectTarget
            ? `Référence ${rejectTarget.transaction_ref} (${rejectTarget.user_email}) — indique le motif afin que l’utilisateur puisse corriger sa soumission.`
            : undefined
        }
      >
        <div className="space-y-4">
          <div>
            <FieldLabel htmlFor="reject-reason">Motif du refus (visible par l’utilisateur)</FieldLabel>
            <Textarea
              id="reject-reason"
              rows={3}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Ex. Référence de transaction introuvable ou montant reçu différent de 15 000 FCFA."
            />
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => setRejectTarget(null)}>
              Annuler
            </Button>
            <Button
              variant="destructive"
              disabled={!rejectTarget || busyId === rejectTarget.id}
              onClick={() => rejectTarget && handleReview(rejectTarget.id, 'rejected', rejectReason)}
            >
              Confirmer le refus
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

// ======================= ADMIN USERS PAGE =======================
export function AdminUsersPage() {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [institution, setInstitution] = useState('');
  const [level, setLevel] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ id: number; email: string } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin-users', q, institution, level, specialty],
    queryFn: () =>
      apiRequest<{
        users: Array<{
          id: number;
          first_name: string;
          last_name: string;
          email: string;
          status: 'active' | 'suspended';
          payment_status?: 'unpaid' | 'pending' | 'paid' | 'rejected' | 'exempt';
          role_slug: 'student' | 'admin';
          role_name: string;
          institution_name: string;
          study_level: string;
          field_of_study: string;
          specialty: string;
          last_login_at: string | null;
          used_bytes: number;
          quota_bytes: number;
          semesters_count: number;
          subjects_count: number;
        }>;
      }>(
        `/api/admin/users?q=${encodeURIComponent(q)}&institution=${encodeURIComponent(institution)}&level=${encodeURIComponent(level)}&specialty=${encodeURIComponent(specialty)}`
      ),
  });

  const updateUser = async (id: number, payload: Record<string, unknown>, msg: string) => {
    try {
      await apiRequest(`/api/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      toast.success(msg);
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Modification impossible.');
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/admin/users/${deleteTarget.id}`, { method: 'DELETE' });
      toast.success('Compte utilisateur supprimé.');
      setDeleteTarget(null);
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Suppression impossible.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
        <h1 className="font-display text-2xl font-bold text-[#0B162C] dark:text-white">Gestion des utilisateurs</h1>
        <p className="mt-1 text-sm text-slate-500">
          Recherche, filtrage multicritère, attribution des rôles, quotas et suspension des comptes.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom ou e-mail..." className="pl-9" />
        </div>
        <Input value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="Filtrer par établissement" />
        <Input value={level} onChange={(e) => setLevel(e.target.value)} placeholder="Filtrer par niveau (L3, M1...)" />
        <Input value={specialty} onChange={(e) => setSpecialty(e.target.value)} placeholder="Filtrer par filière / spécialité" />
      </div>

      {isLoading ? (
        <SkeletonRows count={4} />
      ) : (data?.users || []).length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#0D1526]">
          Aucun utilisateur ne correspond aux filtres sélectionnés.
        </div>
      ) : (
        <>
          {/* Responsive Card Grid for Mobile, Tablet & Compact Laptop (< 1280px) */}
          <div className="grid gap-3 md:grid-cols-2 xl:hidden">
            {(data?.users || []).map((u) => {
              const isAdminRow = u.role_slug === 'admin';
              const payStatus = isAdminRow ? 'exempt' : u.payment_status || 'unpaid';
              return (
                <article
                  key={u.id}
                  className="flex flex-col justify-between gap-3.5 rounded-2xl border border-slate-200 bg-white p-4 text-xs dark:border-slate-800 dark:bg-[#0D1526]"
                >
                  {/* Identity & Account Status */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                        {u.first_name} {u.last_name}
                      </p>
                      <p className="truncate text-slate-500" title={u.email}>
                        {u.email}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-medium whitespace-nowrap ${
                        u.status === 'active'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {u.status === 'active' ? 'Actif' : 'Suspendu'}
                    </span>
                  </div>

                  {/* Academic Path */}
                  <div className="rounded-xl bg-slate-50/80 p-3 dark:bg-slate-900/40">
                    <p className="font-medium leading-snug text-slate-800 dark:text-slate-200">
                      {u.institution_name || 'Établissement non renseigné'}
                    </p>
                    <p className="mt-0.5 text-slate-500">
                      {u.study_level || '—'} · {u.field_of_study || '—'}
                    </p>

                    <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-800">
                      <div className="min-w-0">
                        <p className="text-[11px] text-slate-400">Accès 15 000 F</p>
                        {isAdminRow ? (
                          <p className="mt-0.5 font-medium text-blue-600 dark:text-blue-400">Admin (exempté)</p>
                        ) : (
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span
                              className={`font-medium whitespace-nowrap ${
                                payStatus === 'paid'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : payStatus === 'pending'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {payStatus === 'paid'
                                ? 'Payé'
                                : payStatus === 'pending'
                                  ? 'En attente'
                                  : payStatus === 'rejected'
                                    ? 'Refusé'
                                    : 'Non payé'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateUser(
                                  u.id,
                                  { payment_status: payStatus === 'paid' ? 'unpaid' : 'paid' },
                                  payStatus === 'paid' ? 'Accès payant révoqué.' : 'Accès SORA activé manuellement.'
                                )
                              }
                              className="text-[11px] font-medium text-accent hover:underline cursor-pointer whitespace-nowrap"
                            >
                              {payStatus === 'paid' ? 'Révoquer' : 'Activer'}
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 text-right">
                        <p className="text-[11px] text-slate-400">Stockage</p>
                        <p className="mt-0.5 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {formatBytes(u.used_bytes)} / {formatBytes(u.quota_bytes)}
                        </p>
                      </div>

                      <div className="col-span-2 flex items-center justify-between text-[11px] text-slate-400">
                        <span>Dernière connexion</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-300">
                          {u.last_login_at ? formatDateTime(u.last_login_at) : '—'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Role & Actions Footer */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                    <Select
                      aria-label={`Rôle de ${u.first_name} ${u.last_name}`}
                      value={u.role_slug}
                      onChange={(e) => updateUser(u.id, { role_slug: e.target.value }, 'Rôle mis à jour.')}
                      className="h-9 min-w-[152px] flex-1 text-xs sm:flex-none"
                    >
                      <option value="student">Étudiant</option>
                      <option value="admin">Administrateur</option>
                    </Select>

                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="whitespace-nowrap"
                        onClick={() =>
                          updateUser(
                            u.id,
                            { status: u.status === 'active' ? 'suspended' : 'active' },
                            u.status === 'active' ? 'Compte suspendu.' : 'Compte réactivé.'
                          )
                        }
                      >
                        {u.status === 'active' ? (
                          <>
                            <UserX className="h-3.5 w-3.5 text-amber-600" /> Suspendre
                          </>
                        ) : (
                          <>
                            <UserCheck className="h-3.5 w-3.5 text-emerald-600" /> Réactiver
                          </>
                        )}
                      </Button>
                      <button
                        type="button"
                        aria-label="Supprimer le compte"
                        onClick={() => setDeleteTarget({ id: u.id, email: u.email })}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Wide Desktop Data Table (>= 1280px) */}
          <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1526] xl:block">
            <table className="w-full min-w-[1060px] text-left text-xs">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-slate-500 dark:border-slate-800 dark:bg-slate-900/40">
                <tr>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Utilisateur</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Parcours</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Rôle</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Accès 15 000 F</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Statut</th>
                  <th className="px-4 py-3 text-right font-medium whitespace-nowrap">Stockage</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Dernière connexion</th>
                  <th className="px-4 py-3 text-right font-medium whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(data?.users || []).map((u) => {
                  const isAdminRow = u.role_slug === 'admin';
                  const payStatus = isAdminRow ? 'exempt' : u.payment_status || 'unpaid';
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/30">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {u.first_name} {u.last_name}
                        </p>
                        <p className="max-w-[220px] truncate text-slate-500" title={u.email}>
                          {u.email}
                        </p>
                      </td>
                      <td className="min-w-[220px] max-w-[280px] px-4 py-3">
                        <p
                          className="line-clamp-2 leading-snug text-slate-800 dark:text-slate-200"
                          title={u.institution_name || '—'}
                        >
                          {u.institution_name || '—'}
                        </p>
                        <p
                          className="mt-0.5 truncate text-slate-500"
                          title={`${u.study_level || '—'} · ${u.field_of_study || '—'}`}
                        >
                          {u.study_level || '—'} · {u.field_of_study || '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <Select
                          aria-label={`Rôle de ${u.first_name} ${u.last_name}`}
                          value={u.role_slug}
                          onChange={(e) => updateUser(u.id, { role_slug: e.target.value }, 'Rôle mis à jour.')}
                          className="h-8 min-w-[148px] text-xs"
                        >
                          <option value="student">Étudiant</option>
                          <option value="admin">Administrateur</option>
                        </Select>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {isAdminRow ? (
                          <span className="font-medium text-blue-600 dark:text-blue-400">Admin (exempté)</span>
                        ) : (
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-medium ${
                                payStatus === 'paid'
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : payStatus === 'pending'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {payStatus === 'paid'
                                ? 'Payé'
                                : payStatus === 'pending'
                                  ? 'En attente'
                                  : payStatus === 'rejected'
                                    ? 'Refusé'
                                    : 'Non payé'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                updateUser(
                                  u.id,
                                  { payment_status: payStatus === 'paid' ? 'unpaid' : 'paid' },
                                  payStatus === 'paid' ? 'Accès payant révoqué.' : 'Accès SORA activé manuellement.'
                                )
                              }
                              className="text-[11px] font-medium text-accent hover:underline cursor-pointer"
                            >
                              {payStatus === 'paid' ? 'Révoquer' : 'Activer'}
                            </button>
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`font-medium ${
                            u.status === 'active'
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-red-600 dark:text-red-400'
                          }`}
                        >
                          {u.status === 'active' ? 'Actif' : 'Suspendu'}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {formatBytes(u.used_bytes)} / {formatBytes(u.quota_bytes)}
                      </td>
                      <td className="px-4 py-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {u.last_login_at ? formatDateTime(u.last_login_at) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="whitespace-nowrap"
                            onClick={() =>
                              updateUser(
                                u.id,
                                { status: u.status === 'active' ? 'suspended' : 'active' },
                                u.status === 'active' ? 'Compte suspendu.' : 'Compte réactivé.'
                              )
                            }
                          >
                            {u.status === 'active' ? (
                              <>
                                <UserX className="h-3.5 w-3.5 text-amber-600" /> Suspendre
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3.5 w-3.5 text-emerald-600" /> Réactiver
                              </>
                            )}
                          </Button>
                          <button
                            type="button"
                            aria-label="Supprimer le compte"
                            onClick={() => setDeleteTarget({ id: u.id, email: u.email })}
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        title="Supprimer ce compte utilisateur ?"
        message={`Le compte ${deleteTarget?.email || ''} et toutes ses données associées seront supprimés définitivement.`}
      />
    </div>
  );
}

// ======================= ADMIN ACADEMICS SUPERVISION =======================
export function AdminAcademicsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-academics'],
    queryFn: () =>
      apiRequest<{
        institutions: Array<{ id: number; name: string; country: string; city: string; student_count: number }>;
        fields: Array<{ field: string; students: number }>;
        anomalies: Array<{ type: string; entity_id: number; label: string; owner_email: string; created_at: string }>;
      }>('/api/admin/academics'),
  });

  if (isLoading) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
        <h1 className="font-display text-2xl font-bold text-[#0B162C] dark:text-white">Supervision académique</h1>
        <p className="mt-1 text-sm text-slate-500">
          Statistiques globales des établissements, filières et détection d’anomalies structurelles.
        </p>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#0D1526] dark:text-slate-300">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
        <span>
          <strong>Confidentialité garantie :</strong> la supervision académique présente exclusivement des métadonnées agrégées. Les notes privées et contenus personnels des étudiants ne sont jamais exposés.
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1526]">
          <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">Établissements</h2>
          <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
            {(data?.institutions || []).map((inst) => (
              <li key={inst.id} className="flex items-center justify-between py-2.5">
                <div>
                  <p className="font-medium text-slate-900 dark:text-white">{inst.name}</p>
                  <p className="text-slate-400">
                    {inst.country} {inst.city ? `· ${inst.city}` : ''}
                  </p>
                </div>
                <span className="font-mono font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                  {inst.student_count} inscrit{inst.student_count > 1 ? 's' : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1526]">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Anomalies détectées (semestres sans UE)
            </h2>
          </div>
          {(data?.anomalies?.length ?? 0) === 0 ? (
            <p className="mt-4 text-xs text-slate-500">Aucune anomalie structurelle détectée.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-100 text-xs dark:divide-slate-800">
              {data!.anomalies.map((a) => (
                <li key={a.entity_id} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white">{a.label}</p>
                    <p className="text-slate-400">{a.owner_email}</p>
                  </div>
                  <span className="font-mono text-slate-400">{formatShortDate(a.created_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

// ======================= ADMIN STORAGE SUPERVISION =======================
export function AdminStoragePage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['admin-storage'],
    queryFn: () =>
      apiRequest<{
        files: Array<{
          id: number;
          display_name: string;
          extension: string;
          size_bytes: number;
          is_flagged: number;
          flag_reason: string;
          created_at: string;
          owner_email: string;
        }>;
        topConsumers: Array<{
          id: number;
          first_name: string;
          last_name: string;
          email: string;
          used_bytes: number;
          quota_bytes: number;
        }>;
      }>('/api/admin/storage'),
  });

  const toggleFlag = async (id: number, currentlyFlagged: boolean) => {
    await apiRequest(`/api/admin/storage/documents/${id}/flag`, {
      method: 'PATCH',
      body: JSON.stringify({
        is_flagged: !currentlyFlagged,
        flag_reason: !currentlyFlagged ? 'Vérification de conformité requise' : '',
      }),
    });
    toast.success(!currentlyFlagged ? 'Fichier signalé.' : 'Signalement levé.');
    qc.invalidateQueries({ queryKey: ['admin-storage'] });
  };

  if (isLoading) return <SkeletonRows count={4} />;

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5 dark:border-slate-800">
        <h1 className="font-display text-2xl font-bold text-[#0B162C] dark:text-white">Supervision des fichiers & stockage</h1>
        <p className="mt-1 text-sm text-slate-500">
          Suivi des volumes utilisés et gestion des signalements sur métadonnées uniquement (sans accès automatique aux contenus privés).
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-[#0D1526]">
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
          Métadonnées des documents stockés ({data?.files.length || 0})
        </h2>
        {(data?.files.length ?? 0) === 0 ? (
          <p className="mt-4 text-xs text-slate-500">Aucun document téléversé sur la plateforme.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
              <thead className="border-b border-slate-100 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2 pr-4 font-medium">Nom du fichier</th>
                  <th className="py-2 pr-4 font-medium">Format</th>
                  <th className="py-2 pr-4 font-medium">Propriétaire</th>
                  <th className="py-2 pr-4 font-medium text-right">Taille</th>
                  <th className="py-2 font-medium text-right">Modération</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data!.files.map((f) => (
                  <tr key={f.id}>
                    <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-white">{f.display_name}</td>
                    <td className="py-2.5 pr-4 font-mono uppercase text-slate-500">.{f.extension}</td>
                    <td className="py-2.5 pr-4 text-slate-500">{f.owner_email}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums">{formatBytes(f.size_bytes)}</td>
                    <td className="py-2.5 text-right">
                      <Button variant="ghost" size="sm" onClick={() => toggleFlag(f.id, f.is_flagged === 1)}>
                        <Flag className={`h-3.5 w-3.5 ${f.is_flagged === 1 ? 'text-red-600' : 'text-slate-400'}`} />
                        {f.is_flagged === 1 ? 'Retirer signalement' : 'Signaler'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ======================= ADMIN SETTINGS & BROADCAST =======================
export function AdminSettingsPage() {
  const qc = useQueryClient();
  const [broadcast, setBroadcast] = useState({ title: '', message: '' });

  const { data: settings, isLoading } = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => apiRequest<ApplicationSettings>('/api/admin/settings'),
  });

  const [draft, setDraft] = useState<Partial<ApplicationSettings>>({});
  const current = { ...settings, ...draft } as ApplicationSettings;

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          app_name: current.app_name,
          slogan: current.slogan,
          primary_color: current.primary_color,
          accent_color: current.accent_color,
          max_file_size_mb: Number(current.max_file_size_mb),
          allowed_extensions: current.allowed_extensions,
          default_quota_mb: Number(current.default_quota_mb),
          maintenance_mode: Boolean(current.maintenance_mode),
          general_announcement: current.general_announcement,
          terms_of_service: current.terms_of_service,
          subscription_amount_fcfa: Number(current.subscription_amount_fcfa ?? 15000),
          payment_phone_number: current.payment_phone_number || '+221 78 454 47 15',
        }),
      });
      toast.success('Paramètres globaux mis à jour.');
      qc.invalidateQueries({ queryKey: ['admin-settings'] });
      qc.invalidateQueries({ queryKey: ['admin-payments'] });
      qc.invalidateQueries({ queryKey: ['public-config'] });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Erreur.');
    }
  };

  const sendBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ sent: number }>('/api/admin/broadcast', {
        method: 'POST',
        body: JSON.stringify(broadcast),
      });
      toast.success(`Notification envoyée à ${res.sent} utilisateur(s).`);
      setBroadcast({ title: '', message: '' });
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Échec de l’envoi.');
    }
  };

  if (isLoading || !settings) return <SkeletonRows count={4} />;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <form
        onSubmit={saveSettings}
        className="min-w-0 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#0D1526] lg:col-span-8"
      >
        <h1 className="font-display text-xl font-bold text-[#0B162C] dark:text-white">Paramètres de la plateforme</h1>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <FieldLabel>Nom de l’application</FieldLabel>
            <Input value={current.app_name || ''} onChange={(e) => setDraft({ ...draft, app_name: e.target.value })} />
          </div>
          <div>
            <FieldLabel>Slogan</FieldLabel>
            <Input value={current.slogan || ''} onChange={(e) => setDraft({ ...draft, slogan: e.target.value })} />
          </div>
          <div>
            <FieldLabel>Montant d’accès SORA (FCFA)</FieldLabel>
            <Input
              type="number"
              min={500}
              value={current.subscription_amount_fcfa ?? 15000}
              onChange={(e) => setDraft({ ...draft, subscription_amount_fcfa: Number(e.target.value) })}
              className="font-mono"
            />
          </div>
          <div>
            <FieldLabel>Numéro destination Wave / Orange Money</FieldLabel>
            <Input
              value={current.payment_phone_number ?? '+221 78 454 47 15'}
              onChange={(e) => setDraft({ ...draft, payment_phone_number: e.target.value })}
              className="font-mono"
            />
          </div>
          <div>
            <FieldLabel>Taille max par fichier (Mo)</FieldLabel>
            <Input
              type="number"
              value={current.max_file_size_mb ?? 25}
              onChange={(e) => setDraft({ ...draft, max_file_size_mb: Number(e.target.value) })}
            />
          </div>
          <div>
            <FieldLabel>Quota par défaut / étudiant (Mo)</FieldLabel>
            <Input
              type="number"
              value={current.default_quota_mb ?? 500}
              onChange={(e) => setDraft({ ...draft, default_quota_mb: Number(e.target.value) })}
            />
          </div>
        </div>

        <div>
          <FieldLabel>Formats autorisés (séparés par des virgules)</FieldLabel>
          <Input
            value={current.allowed_extensions || ''}
            onChange={(e) => setDraft({ ...draft, allowed_extensions: e.target.value })}
            className="font-mono text-xs"
          />
        </div>

        <div>
          <FieldLabel optional>Bandeau d’annonce générale</FieldLabel>
          <Input
            value={current.general_announcement || ''}
            onChange={(e) => setDraft({ ...draft, general_announcement: e.target.value })}
            placeholder="Ex. Bienvenue pour la rentrée universitaire !"
          />
        </div>

        <div>
          <FieldLabel>Conditions d’utilisation</FieldLabel>
          <Textarea
            rows={4}
            value={current.terms_of_service || ''}
            onChange={(e) => setDraft({ ...draft, terms_of_service: e.target.value })}
          />
        </div>

        <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(current.maintenance_mode)}
            onChange={(e) => setDraft({ ...draft, maintenance_mode: e.target.checked ? 1 : 0 })}
          />
          Activer le mode maintenance (seuls les administrateurs restent connectés)
        </label>

        <div className="flex justify-end pt-2">
          <Button type="submit" variant="primary">
            Enregistrer les paramètres
          </Button>
        </div>
      </form>

      <form
        onSubmit={sendBroadcast}
        className="min-w-0 h-fit space-y-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6 dark:border-slate-800 dark:bg-[#0D1526] lg:col-span-4"
      >
        <div className="flex items-center gap-2">
          <Megaphone className="h-4 w-4 text-accent" />
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Notification générale
          </h2>
        </div>
        <p className="text-xs text-slate-500">
          Diffuse une alerte importante dans le centre de notifications de tous les utilisateurs actifs.
        </p>
        <div>
          <FieldLabel>Titre</FieldLabel>
          <Input required value={broadcast.title} onChange={(e) => setBroadcast({ ...broadcast, title: e.target.value })} />
        </div>
        <div>
          <FieldLabel>Message</FieldLabel>
          <Textarea
            required
            rows={4}
            value={broadcast.message}
            onChange={(e) => setBroadcast({ ...broadcast, message: e.target.value })}
          />
        </div>
        <Button type="submit" variant="navy" className="w-full">
          Diffuser l’alerte
        </Button>
      </form>
    </div>
  );
}

// ======================= ADMIN ACTIVITY LOGS =======================
export function AdminLogsPage() {
  const [actionFilter, setActionFilter] = useState('');
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ['admin-logs', actionFilter],
    queryFn: () =>
      apiRequest<ActivityLogItem[]>(`/api/admin/logs?action=${encodeURIComponent(actionFilter)}&limit=120`),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5 dark:border-slate-800">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#0B162C] dark:text-white">Journal d’activité</h1>
          <p className="mt-1 text-sm text-slate-500">Traçabilité des connexions, modifications et actions administratives.</p>
        </div>
        <Select value={actionFilter} onChange={(e) => setActionFilter(e.target.value)} className="w-full sm:w-48">
          <option value="">Toutes les actions</option>
          <option value="login">Connexions</option>
          <option value="register">Inscriptions</option>
          <option value="payment_submit">Soumissions paiement</option>
          <option value="payment_approve">Paiements validés</option>
          <option value="payment_reject">Paiements refusés</option>
          <option value="create">Créations</option>
          <option value="update">Modifications</option>
          <option value="delete">Suppressions</option>
          <option value="suspend">Suspensions</option>
          <option value="role_change">Changements de rôle</option>
          <option value="broadcast">Diffusions</option>
        </Select>
      </div>

      {isLoading ? (
        <SkeletonRows count={5} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1526]">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="border-b border-slate-100 bg-slate-50/70 text-slate-500 dark:border-slate-800 dark:bg-slate-900/40">
              <tr>
                <th className="px-4 py-3 font-medium">Horodatage</th>
                <th className="px-4 py-3 font-medium">Acteur</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Entité</th>
                <th className="px-4 py-3 font-medium">Détails</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-2.5 font-mono tabular-nums text-slate-500">{formatDateTime(log.created_at)}</td>
                  <td className="px-4 py-2.5 text-slate-800 dark:text-slate-200">
                    {log.actor_email || 'Système'} <span className="text-slate-400">({log.actor_role})</span>
                  </td>
                  <td className="px-4 py-2.5 font-mono font-semibold text-accent">{log.action}</td>
                  <td className="px-4 py-2.5 text-slate-500">{log.entity_type}</td>
                  <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
