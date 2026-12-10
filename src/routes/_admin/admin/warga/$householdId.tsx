import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Eye } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { IdentityRevealDialog } from '@/features/residents/IdentityRevealDialog';
import { UnitOwnerSection } from '@/features/residents/UnitOwnerSection';
import type { Database } from '@/lib/database.types';
import { toAppError } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { supabase } from '@/lib/supabase';

export const Route = createFileRoute('/_admin/admin/warga/$householdId')({
  component: HouseholdDetailPage,
});

function HouseholdDetailPage() {
  const { householdId } = Route.useParams();
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();

  const isKetuaRt = claims?.roles.includes('ketua_rt') ?? false;
  const rtScopes = new Set(claims?.rt_scopes ?? []);

  const detailQuery = useQuery({
    queryKey: ['residents', 'household', householdId],
    queryFn: async () => {
      const { data: hh, error } = await supabase
        .from('households')
        .select('*, units(id, label, billing_party), rts(number)')
        .eq('id', householdId)
        .maybeSingle();
      if (error) throw error;
      if (!hh) return null;

      const { data: residents, error: resErr } = await supabase
        .from('residents')
        .select('*')
        .eq('household_id', householdId)
        .order('is_active', { ascending: false })
        .order('created_at', { ascending: true });
      if (resErr) throw resErr;

      return { hh, residents: residents ?? [] };
    },
  });

  const [revealTarget, setRevealTarget] = useState<{
    type: 'resident' | 'household';
    id: string;
    label: string;
  } | null>(null);
  const [moveOutOpen, setMoveOutOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-4">
        <PageHeader title="Detail Kartu Keluarga" backTo="/admin/warga" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const record = detailQuery.data;
  if (!record) {
    return <PageHeader title="Data keluarga tidak ditemukan" backTo="/admin/warga" />;
  }

  const { hh, residents } = record;
  const unitRel = hh.units as { id?: string; label?: string; billing_party?: string } | null;
  const rtRel = hh.rts as { number?: number } | null;
  const canReveal = isKetuaRt && rtScopes.has(hh.rt_id);

  async function handleMoveOut() {
    setBusy(true);
    try {
      const { error } = await supabase.rpc('mark_household_moved_out', {
        p_household_id: householdId,
      });
      if (error) throw error;
      toast.success('Keluarga ditandai sudah pindah.');
      setMoveOutOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['residents'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Rumah ${unitRel?.label ?? '-'} · RT ${String(rtRel?.number ?? 0).padStart(2, '0')}`}
        backTo="/admin/warga"
        actions={
          hh.status === 'verified' ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setMoveOutOpen(true)}>
              Tandai Pindah Rumah
            </Button>
          ) : null
        }
      />

      <Card>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Informasi Hunian</CardTitle>
            <StatusBadge domain="household" value={hh.status} />
          </div>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <span className="block text-text-muted">Status hunian</span>
            <strong>{t(`enums.household_occupancy.${hh.occupancy}`)}</strong>
          </div>
          <div>
            <span className="block text-text-muted">Mulai tinggal</span>
            <strong className="num">{hh.move_in_date ? formatDate(hh.move_in_date) : '-'}</strong>
          </div>
          <div className="flex items-center gap-2">
            <div>
              <span className="block text-text-muted">No. KK tersamar</span>
              <strong className="num">{hh.kk_number_masked ?? '-'}</strong>
            </div>
            {canReveal && hh.kk_number_masked ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setRevealTarget({
                    type: 'household',
                    id: hh.id,
                    label: `Rumah ${unitRel?.label ?? ''}`,
                  })
                }
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
                <span>Lihat</span>
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {unitRel?.id ? (
        <UnitOwnerSection
          unitId={unitRel.id}
          unitLabel={unitRel.label ?? '-'}
          currentBillingParty={(unitRel.billing_party ?? 'owner') as Database['public']['Enums']['billing_party']}
          canEdit={Boolean(claims?.roles.includes('super_admin') || canReveal)}
        />
      ) : null}

      <div className="overflow-x-auto rounded-[14px] border border-divider bg-surface">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-divider bg-surface-subtle text-text-muted">
            <tr>
              <th className="px-4 py-3 font-semibold">Nama</th>
              <th className="px-4 py-3 font-semibold">Hubungan</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">NIK</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-divider">
            {residents.map((r) => (
              <tr key={r.id}>
                <td className="px-4 py-3 font-medium text-text">{r.full_name}</td>
                <td className="px-4 py-3 text-text-muted">
                  {t(`enums.relationship.${r.relationship}`)}
                </td>
                <td className="px-4 py-3 text-text-muted">
                  {r.is_active ? t(`enums.residency_status.${r.residency_status}`) : 'Tidak aktif'}
                </td>
                <td className="num px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span>{r.nik_masked ?? '-'}</span>
                    {canReveal && r.nik_masked ? (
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

      <ConfirmDialog
        open={moveOutOpen}
        onOpenChange={setMoveOutOpen}
        variant="destructive"
        title="Tandai keluarga pindah rumah?"
        description="Status rumah akan diubah menjadi kosong dan anggota keluarga akan dinonaktifkan."
        confirmLabel="Tandai Pindah"
        loading={busy}
        onConfirm={handleMoveOut}
      />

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
