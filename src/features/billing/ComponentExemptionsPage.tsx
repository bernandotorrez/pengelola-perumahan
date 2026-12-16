import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Ban, Plus } from '@/components/icons';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Combobox } from '@/components/ui/combobox';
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
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { listUnits } from '@/features/structure/api';
import { toAppError } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import {
  addExemption,
  listBillingComponents,
  listBillingRates,
  listExemptions,
  revokeExemption,
  type BillingComponentRow,
  type BillingRateRow,
  type ExemptionListItem,
} from './api';

function currentJakartaMonthStart(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${y}-${m}`;
}

function rateAt(rates: BillingRateRow[], componentId: string, month: string): number {
  const from = `${month}-01`;
  const row = rates
    .filter((r) => r.component_id === componentId && r.effective_from <= from)
    .sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0];
  return row ? row.amount : 0;
}

type ExemptionStatus = 'Aktif' | 'Terjadwal' | 'Berakhir' | 'Dicabut';

function statusOf(e: ExemptionListItem, currentMonth: string): ExemptionStatus {
  if (e.revoked_at) return 'Dicabut';
  if (e.valid_until && e.valid_until < `${currentMonth}-01`) return 'Berakhir';
  if (e.valid_from > `${currentMonth}-01`) return 'Terjadwal';
  return 'Aktif';
}

export function ComponentExemptionsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const currentMonth = currentJakartaMonthStart();

  const exemptionsQuery = useQuery({ queryKey: ['billing', 'exemptions'], queryFn: listExemptions });
  const componentsQuery = useQuery({ queryKey: ['billing', 'components'], queryFn: listBillingComponents });
  const ratesQuery = useQuery({ queryKey: ['billing', 'rates'], queryFn: listBillingRates });
  const unitsQuery = useQuery({ queryKey: ['structure', 'units'], queryFn: listUnits });

  const [dialogOpen, setDialogOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<ExemptionListItem | null>(null);
  const [revoking, setRevoking] = useState(false);

  const components = useMemo(() => componentsQuery.data ?? [], [componentsQuery.data]);
  const names = useMemo(() => new Map(components.map((c) => [c.id, c.name])), [components]);
  const exemptions = exemptionsQuery.data ?? [];

  async function handleRevoke() {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await revokeExemption(revokeTarget.id);
      toast.success('Pengecualian dicabut. Tagihan yang sudah terbit tidak berubah.');
      setRevokeTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['billing', 'exemptions'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setRevoking(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Button asChild variant="ghost" size="sm">
          <Link to="/admin/tagihan/tarif">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Tarif IPL</span>
          </Link>
        </Button>
      </div>

      <PageHeader
        title="Pengecualian Rumah"
        subtitle="Bebaskan satu rumah dari komponen IPL tertentu, misalnya iuran sampah untuk rumah yang belum dihuni."
        actions={
          <Button type="button" onClick={() => setDialogOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah pengecualian</span>
          </Button>
        }
      />

      <DataPanel title="Daftar Pengecualian" count={exemptions.length} flush>
        {exemptionsQuery.isLoading ? (
          <div className="p-4">
            <Skeleton className="h-28 w-full" />
          </div>
        ) : exemptions.length === 0 ? (
          <div className="p-4">
            <EmptyState icon={<Ban className="size-6" aria-hidden="true" />} title="Belum ada pengecualian" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="sp-table">
              <thead>
                <tr>
                  <th className="font-medium">Rumah</th>
                  <th className="font-medium">Komponen</th>
                  <th className="font-medium">Mulai</th>
                  <th className="font-medium">Sampai</th>
                  <th className="font-medium">Alasan</th>
                  <th className="font-medium">Status</th>
                  <th className="font-medium">
                    <span className="sr-only">Aksi</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {exemptions.map((e) => {
                  const status = statusOf(e, currentMonth);
                  const componentName = names.get(e.component_id) ?? 'Komponen';
                  return (
                    <tr key={e.id} className="border-b border-divider last:border-b-0">
                      <td className="font-semibold">{e.unit_label}</td>
                      <td>{componentName}</td>
                      <td>{formatDate(e.valid_from)}</td>
                      <td>{e.valid_until ? formatDate(e.valid_until) : 'Tanpa batas'}</td>
                      <td className="text-text-muted">{e.reason}</td>
                      <td>{status}</td>
                      <td>
                        {status === 'Aktif' || status === 'Terjadwal' ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Cabut pengecualian ${e.unit_label} ${componentName}`}
                            onClick={() => setRevokeTarget(e)}
                          >
                            Cabut
                          </Button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </DataPanel>

      {dialogOpen ? (
        <AddExemptionDialog
          components={components.filter((c) => c.is_active)}
          rates={ratesQuery.data ?? []}
          exemptions={exemptions}
          units={(unitsQuery.data ?? []).map((u) => ({ id: u.id, label: u.label }))}
          currentMonth={currentMonth}
          onClose={() => setDialogOpen(false)}
          onSaved={() => {
            setDialogOpen(false);
            void queryClient.invalidateQueries({ queryKey: ['billing', 'exemptions'] });
          }}
        />
      ) : null}

      <ConfirmDialog
        open={revokeTarget !== null}
        onOpenChange={(open) => {
          if (!open) setRevokeTarget(null);
        }}
        title="Cabut pengecualian?"
        description="Tagihan berikutnya akan memuat komponen ini lagi. Tagihan yang sudah terbit tidak berubah."
        confirmLabel="Cabut"
        variant="destructive"
        loading={revoking}
        onConfirm={() => void handleRevoke()}
      />
    </div>
  );
}

function AddExemptionDialog({
  components,
  rates,
  exemptions,
  units,
  currentMonth,
  onClose,
  onSaved,
}: {
  components: BillingComponentRow[];
  rates: BillingRateRow[];
  exemptions: ExemptionListItem[];
  units: Array<{ id: string; label: string }>;
  currentMonth: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [unitId, setUnitId] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [fromMonth, setFromMonth] = useState(currentMonth);
  const [untilMonth, setUntilMonth] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const fromDate = `${fromMonth}-01`;
  const untilDate = untilMonth ? `${untilMonth}-01` : null;
  const ofUnit = exemptions.filter((e) => e.unit_id === unitId && !e.revoked_at);
  // What the house is already exempt from in the first month of this exemption.
  const alreadyExempt = new Set(
    ofUnit
      .filter((e) => e.valid_from <= fromDate && (!e.valid_until || e.valid_until >= fromDate))
      .map((e) => e.component_id),
  );
  const reduced = components.reduce(
    (sum, c) =>
      selected.includes(c.id) || alreadyExempt.has(c.id) ? sum : sum + rateAt(rates, c.id, fromMonth),
    0,
  );
  const overlapping = components.filter(
    (c) =>
      selected.includes(c.id) &&
      ofUnit.some(
        (e) =>
          e.component_id === c.id &&
          (untilDate === null || e.valid_from <= untilDate) &&
          (!e.valid_until || e.valid_until >= fromDate),
      ),
  );

  const valid =
    overlapping.length === 0 &&
    unitId !== '' &&
    selected.length > 0 &&
    reason.trim().length >= 5 &&
    fromMonth >= currentMonth &&
    (untilMonth === '' || untilMonth >= fromMonth);

  function toggle(id: string, checked: boolean) {
    setSelected((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setSaving(true);
    try {
      await addExemption({
        unitId,
        componentIds: selected,
        validFrom: `${fromMonth}-01`,
        validUntil: untilMonth ? `${untilMonth}-01` : null,
        reason: reason.trim(),
      });
      toast.success('Pengecualian disimpan.');
      onSaved();
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Tambah pengecualian</DialogTitle>
          <DialogDescription>
            Rumah yang dipilih tidak ditagih komponen yang dicentang selama periode ini.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <FormField label="Rumah" required>
            <Combobox
              options={units.map((u) => ({ value: u.id, label: u.label }))}
              value={unitId}
              onValueChange={setUnitId}
              placeholder="Pilih rumah"
              searchPlaceholder="Cari rumah"
            />
          </FormField>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-text">Komponen yang dibebaskan</legend>
            {components.map((c) => (
              <label key={c.id} className="flex items-center gap-3 text-base text-text">
                <Checkbox
                  aria-label={c.name}
                  checked={selected.includes(c.id)}
                  onCheckedChange={(v) => toggle(c.id, v === true)}
                />
                <span>{c.name}</span>
              </label>
            ))}
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Mulai bulan" required>
              <Input
                type="month"
                min={currentMonth}
                value={fromMonth}
                onChange={(e) => setFromMonth(e.target.value)}
              />
            </FormField>
            <FormField label="Sampai bulan (opsional)">
              <Input
                type="month"
                min={fromMonth}
                value={untilMonth}
                onChange={(e) => setUntilMonth(e.target.value)}
              />
            </FormField>
          </div>
          <p className="-mt-2 text-sm text-text-muted">
            Kosongkan &ldquo;Sampai bulan&rdquo; bila tanpa batas.
          </p>

          <FormField
            label="Alasan"
            required
            hint="Minimal 5 karakter. Jangan menulis NIK atau data identitas."
          >
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} />
          </FormField>

          {overlapping.length > 0 ? (
            <p className="text-sm font-medium text-danger-text" role="alert">
              Rumah ini sudah dikecualikan dari {overlapping.map((c) => c.name).join(', ')} pada
              rentang tersebut. Cabut pengecualian lama atau ubah rentangnya.
            </p>
          ) : null}

          <p className="text-sm text-text-muted">
            Tagihan yang sudah terbit (termasuk bayar di muka) tidak berubah. Batalkan lalu
            terbitkan ulang bila perlu.
          </p>

          <p className="text-base font-semibold text-text" data-testid="exemption-preview">
            Tagihan rumah ini menjadi <Money amount={reduced} />
          </p>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Batal
            </Button>
            <Button type="submit" loading={saving} disabled={!valid}>
              Simpan pengecualian
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
