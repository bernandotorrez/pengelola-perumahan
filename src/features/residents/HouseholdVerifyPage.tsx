import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Eye, UserCheck, XCircle } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { IdentityRevealDialog } from './IdentityRevealDialog';

export interface PendingHouseholdItem {
  id: string;
  unit_id: string;
  rt_id: string;
  unit_label: string;
  rt_number: number;
  occupancy: string;
  move_in_date: string | null;
  kk_number_masked: string | null;
  created_at: string;
  residents: Array<{
    id: string;
    full_name: string;
    relationship: string;
    gender: string | null;
    residency_status: string;
    nik_masked: string | null;
    phone: string | null;
  }>;
}

async function listPendingHouseholds(): Promise<PendingHouseholdItem[]> {
  const { data: hhs, error } = await supabase
    .from('households')
    .select(
      'id, unit_id, rt_id, occupancy, move_in_date, kk_number_masked, created_at, units(label), rts(number)',
    )
    .eq('status', 'pending_verification')
    .order('created_at', { ascending: true });

  if (error) throw error;
  if (!hhs || hhs.length === 0) return [];

  const hhIds = hhs.map((h) => h.id);
  const { data: residents, error: resErr } = await supabase
    .from('residents')
    .select('id, household_id, full_name, relationship, gender, residency_status, nik_masked, phone')
    .in('household_id', hhIds)
    .eq('is_active', true)
    .order('created_at', { ascending: true });

  if (resErr) throw resErr;

  return hhs.map((h) => {
    const unitRel = h.units as { label?: string } | null;
    const rtRel = h.rts as { number?: number } | null;
    return {
      id: h.id,
      unit_id: h.unit_id,
      rt_id: h.rt_id,
      unit_label: unitRel?.label ?? '-',
      rt_number: rtRel?.number ?? 0,
      occupancy: h.occupancy,
      move_in_date: h.move_in_date,
      kk_number_masked: h.kk_number_masked,
      created_at: h.created_at,
      residents: (residents ?? []).filter((r) => r.household_id === h.id),
    };
  });
}

export function HouseholdVerifyPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  const isKetuaRt = claims?.roles.includes('ketua_rt') ?? false;
  const rtScopes = new Set(claims?.rt_scopes ?? []);

  const queueQuery = useQuery({
    queryKey: ['residents', 'pending-verification'],
    queryFn: listPendingHouseholds,
  });

  const [approveTarget, setApproveTarget] = useState<PendingHouseholdItem | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PendingHouseholdItem | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [busy, setBusy] = useState(false);

  const [revealTarget, setRevealTarget] = useState<{
    type: 'resident' | 'household';
    id: string;
    label: string;
  } | null>(null);

  async function handleApprove() {
    if (!approveTarget) return;
    setBusy(true);
    try {
      const { error } = await supabase.rpc('verify_household', {
        p_household_id: approveTarget.id,
        p_decision: 'approve',
      });
      if (error) throw error;
      toast.success(`Data keluarga rumah ${approveTarget.unit_label} disetujui.`);
      setApproveTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['residents'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setBusy(false);
    }
  }

  async function handleReject(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectTarget) return;
    if (rejectReason.trim().length < 5) {
      toast.error('Alasan penolakan minimal 5 karakter.');
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc('verify_household', {
        p_household_id: rejectTarget.id,
        p_decision: 'reject',
        p_reason: rejectReason.trim(),
      });
      if (error) throw error;
      toast.success(`Pengajuan rumah ${rejectTarget.unit_label} dikembalikan untuk perbaikan.`);
      setRejectTarget(null);
      setRejectReason('');
      void queryClient.invalidateQueries({ queryKey: ['residents'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setBusy(false);
    }
  }

  const items = queueQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Verifikasi Data Keluarga (KK)"
        subtitle="Periksa dan setujui pengajuan penghuni baru yang masuk di wilayah RT Anda."
      />

      {queueQuery.isLoading ? (
        <Skeleton className="h-44 w-full" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={<UserCheck className="h-6 w-6" aria-hidden="true" />}
          title="Tidak ada antrean verifikasi KK"
          description="Semua pengajuan data keluarga saat ini sudah diproses."
        />
      ) : (
        <div className="space-y-4">
          {items.map((hh) => {
            const canRevealInRt = isKetuaRt && rtScopes.has(hh.rt_id);
            return (
              <article key={hh.id} aria-label={`Pengajuan ${hh.unit_label}`}>
                <Card>
                <CardHeader className="pb-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle>
                      Rumah {hh.unit_label} · RT {String(hh.rt_number).padStart(2, '0')}
                    </CardTitle>
                    <StatusBadge domain="household" value="pending_verification" />
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid gap-2 text-sm sm:grid-cols-3">
                    <div>
                      <span className="text-text-muted">Status hunian: </span>
                      <strong className="text-text">
                        {t(`enums.household_occupancy.${hh.occupancy}`)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-text-muted">Mulai tinggal: </span>
                      <strong className="num text-text">
                        {hh.move_in_date ? formatDate(hh.move_in_date) : '-'}
                      </strong>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-text-muted">No. KK: </span>
                      <strong className="num text-text">{hh.kk_number_masked ?? '-'}</strong>
                      {canRevealInRt && hh.kk_number_masked ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setRevealTarget({
                              type: 'household',
                              id: hh.id,
                              label: `Rumah ${hh.unit_label}`,
                            })
                          }
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                          <span>Lihat</span>
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  <div className="overflow-x-auto rounded-[10px] border border-divider">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-divider bg-surface-subtle text-text-muted">
                        <tr>
                          <th className="px-3 py-2 font-semibold">Nama</th>
                          <th className="px-3 py-2 font-semibold">Hubungan</th>
                          <th className="px-3 py-2 font-semibold">NIK</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-divider">
                        {hh.residents.map((r) => (
                          <tr key={r.id}>
                            <td className="px-3 py-2 font-medium text-text">{r.full_name}</td>
                            <td className="px-3 py-2 text-text-muted">
                              {t(`enums.relationship.${r.relationship}`)}
                            </td>
                            <td className="num px-3 py-2 text-text">
                              <div className="flex items-center gap-2">
                                <span>{r.nik_masked ?? '-'}</span>
                                {canRevealInRt && r.nik_masked ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      setRevealTarget({
                                        type: 'resident',
                                        id: r.id,
                                        label: r.full_name,
                                      })
                                    }
                                  >
                                    <Eye className="h-4 w-4" aria-hidden="true" />
                                    <span>Lihat NIK</span>
                                  </Button>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setRejectTarget(hh);
                        setRejectReason('');
                      }}
                    >
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                      <span>Tolak / Perlu Perbaikan</span>
                    </Button>
                    <Button type="button" onClick={() => setApproveTarget(hh)}>
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      <span>Setujui KK</span>
                    </Button>
                  </div>
                </CardContent>
              </Card>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(approveTarget)}
        onOpenChange={(open) => {
          if (!open) setApproveTarget(null);
        }}
        title={`Setujui data keluarga ${approveTarget?.unit_label ?? ''}?`}
        description="Akun warga akan langsung aktif untuk mengakses rumah, tagihan IPL, dan informasi perumahan."
        confirmLabel="Setujui KK"
        loading={busy}
        onConfirm={handleApprove}
      />

      <Dialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => {
          if (!open) setRejectTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tolak pengajuan {rejectTarget?.unit_label ?? ''}</DialogTitle>
            <DialogDescription>
              Berikan alasan yang jelas agar warga dapat memperbaiki dan mengirim ulang datanya.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleReject} className="space-y-4">
            <FormField label="Alasan perbaikan" required>
              <Textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                rows={3}
                placeholder="Contoh: Mohon lengkapi nama anggota keluarga sesuai KK."
              />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setRejectTarget(null)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" variant="destructive" loading={busy}>
                Kirim Penolakan
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {revealTarget ? (
        <IdentityRevealDialog
          open
          onOpenChange={(open) => {
            if (!open) setRevealTarget(null);
          }}
          targetType={revealTarget.type}
          targetId={revealTarget.id}
          subjectLabel={revealTarget.label}
        />
      ) : null}
    </div>
  );
}
