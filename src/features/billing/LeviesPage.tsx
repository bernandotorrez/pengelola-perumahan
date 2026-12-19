import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Calendar, Plus, Receipt } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { toAppError } from '@/lib/errors';
import { formatDate, formatRupiah } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import {
  archiveLevy,
  countBillableUnits,
  createLevyDraft,
  listDestinationCashAccounts,
  listLevies,
  publishLevy,
  updateLevy,
  type LevyRow,
} from './api';

/** Select value for "no account of its own": the levy follows the estate's incidental-levy account. */
const FOLLOW_SETTINGS = '__settings__';

const approverList = new Intl.ListFormat('id-ID', { type: 'disjunction' });

export function LeviesPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const leviesQuery = useQuery({
    queryKey: ['billing', 'levies'],
    queryFn: listLevies,
    refetchInterval: ({ state }) =>
      state.data?.some((levy) => levy.approval_level > 0) ? 15_000 : false,
    refetchOnWindowFocus: 'always',
  });
  const rtsQuery = useQuery({
    queryKey: ['structure', 'rts'],
    queryFn: async () => {
      const { data, error } = await supabase.from('rts').select('id, number, name').order('number');
      if (error) throw error;
      return data ?? [];
    },
  });

  const accountsQuery = useQuery({
    queryKey: ['billing', 'destinations'],
    queryFn: listDestinationCashAccounts,
  });
  const accounts = accountsQuery.data ?? [];

  // The form creates a draft, or changes one when `editing` is set.
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<LevyRow | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState<number | null>(50000);
  const [dueDate, setDueDate] = useState('');
  const [selectedRts, setSelectedRts] = useState<string[]>([]);
  const [cashAccountId, setCashAccountId] = useState('');
  const [saving, setSaving] = useState(false);

  const [toPublish, setToPublish] = useState<LevyRow | null>(null);
  const [toDiscard, setToDiscard] = useState<LevyRow | null>(null);
  const [acting, setActing] = useState(false);

  const previewQuery = useQuery({
    queryKey: ['billing', 'levy-preview', toPublish?.id, toPublish?.audience_rt_ids],
    queryFn: () => countBillableUnits(toPublish?.audience_rt_ids ?? null),
    enabled: toPublish !== null,
  });

  const rts = rtsQuery.data ?? [];
  const rtLabel = (rt: { number: number; name: string | null }) =>
    rt.name ?? `RT ${String(rt.number).padStart(2, '0')}`;

  function openCreate() {
    setEditing(null);
    setName('');
    setDescription('');
    setAmount(50000);
    setDueDate('');
    setSelectedRts([]);
    setCashAccountId('');
    setOpen(true);
  }

  function openEdit(levy: LevyRow) {
    setEditing(levy);
    setName(levy.name);
    setDescription(levy.description ?? '');
    setAmount(levy.amount);
    setDueDate(levy.due_date);
    setSelectedRts(levy.audience_rt_ids ?? []);
    setCashAccountId(levy.cash_account_id ?? '');
    setOpen(true);
  }

  async function handleSaveDraft(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !amount || amount <= 0 || !dueDate) {
      toast.error('Nama iuran, nominal, dan tanggal jatuh tempo wajib diisi.');
      return;
    }
    setSaving(true);
    try {
      const input = {
        name,
        description,
        amount,
        dueDate,
        audienceRtIds: selectedRts,
        cashAccountId,
      };
      if (editing) await updateLevy(editing.id, input);
      else await createLevyDraft(input);
      toast.success(
        editing
          ? 'Draf iuran diperbarui. Belum ada tagihan yang terbit.'
          : 'Iuran disimpan sebagai draf. Belum ada tagihan yang terbit; tekan Terbitkan bila sudah siap.',
      );
      setOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['billing'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  async function handlePublish() {
    if (!toPublish) return;
    setActing(true);
    try {
      const houses = await publishLevy(toPublish.id);
      toast.success(
        houses < 0
          ? t('billing.levy.submitted')
          : t('billing.levy.published', { houses }),
      );
      if (houses < 0) void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      await queryClient.invalidateQueries({ queryKey: ['billing'] });
      setToPublish(null);
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setActing(false);
    }
  }

  async function handleDiscard() {
    if (!toDiscard) return;
    setActing(true);
    try {
      await archiveLevy(toDiscard.id);
      toast.success('Draf iuran dihapus.');
      setToDiscard(null);
      void queryClient.invalidateQueries({ queryKey: ['billing'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setActing(false);
    }
  }

  const levies = leviesQuery.data ?? [];

  function audienceText(levy: LevyRow): string {
    if (!levy.audience_rt_ids || levy.audience_rt_ids.length === 0) return 'Semua RT';
    const names = rts.filter((rt) => levy.audience_rt_ids?.includes(rt.id)).map(rtLabel);
    return names.length > 0 ? names.join(', ') : `${levy.audience_rt_ids.length} RT`;
  }

  const previewHouses = previewQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Iuran Insidental"
        subtitle="Kelola pungutan khusus seperti HUT RI, perbaikan gerbang, atau acara warga. Simpan sebagai draf, periksa, lalu terbitkan."
        actions={
          <Button type="button" size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Buat Iuran Insidental</span>
          </Button>
        }
      />

      {leviesQuery.isLoading ? (
        <Skeleton className="h-44 w-full" />
      ) : leviesQuery.isError ? (
        <div role="alert" className="space-y-2">
          <p>{t('billing.levy.loadError')}</p>
          <Button type="button" variant="outline" onClick={() => void leviesQuery.refetch()}>
            {t('common.retry')}
          </Button>
        </div>
      ) : levies.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada iuran insidental"
          description="Buat iuran baru bila ada kegiatan atau perbaikan khusus warga."
        />
      ) : (
        <div className="space-y-3">
          {levies.map((levy) => (
            <Card key={levy.id}>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <CardTitle className="text-base">{levy.name}</CardTitle>
                  <StatusBadge
                    domain="publish"
                    value={levy.approval_level > 0 ? 'pending_approval' : levy.status}
                  />
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-sm text-text-muted">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    {levy.description ? <p className="text-text">{levy.description}</p> : null}
                    <p className="mt-1 inline-flex items-center gap-1.5">
                      <Calendar className="h-4 w-4" aria-hidden="true" />
                      <span>Jatuh tempo {formatDate(levy.due_date)}</span>
                    </p>
                    <p className="mt-1">Target: {audienceText(levy)}</p>
                    {levy.cash_account_id ? (
                      <p className="mt-1">
                        Dibayar ke: {accounts.find((a) => a.id === levy.cash_account_id)?.name ?? 'rekening khusus'}
                      </p>
                    ) : null}
                  </div>
                  <span className="num text-base font-bold text-text">
                    <Money amount={levy.amount} />
                  </span>
                </div>
                {levy.approval_level > 0 ? (
                  <div role="status" className="space-y-1 border-t border-divider pt-3">
                    <p className="font-medium text-text">
                      {levy.approvers.length
                        ? t('billing.levy.waiting', {
                            level: levy.approval_level,
                            approvers: approverList.format(levy.approvers),
                          })
                        : t('billing.levy.noApprover', { level: levy.approval_level })}
                    </p>
                    <p>{t('billing.levy.afterApproval')}</p>
                  </div>
                ) : levy.status === 'draft' ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      aria-label={`Terbitkan ${levy.name}`}
                      onClick={() => setToPublish(levy)}
                    >
                      Terbitkan
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label={`Ubah ${levy.name}`}
                      onClick={() => openEdit(levy)}
                    >
                      Ubah
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`Hapus draf ${levy.name}`}
                      onClick={() => setToDiscard(levy)}
                    >
                      Hapus draf
                    </Button>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? 'Ubah Draf Iuran Insidental' : 'Buat Iuran Insidental'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveDraft} className="space-y-4">
            <FormField label="Nama iuran" required>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contoh: Iuran 17 Agustus 2026"
                required
              />
            </FormField>

            <FormField label="Keterangan (opsional)">
              <Textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </FormField>

            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Nominal per rumah" required>
                <MoneyInput value={amount} onValueChange={setAmount} />
              </FormField>
              <FormField label="Jatuh tempo" required>
                <Input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  required
                />
              </FormField>
            </div>

            <FormField
              label="Rekening tujuan bayar"
              hint="Isi bila iuran ini harus masuk ke satu rekening tertentu. Biarkan bila warga boleh memilih rekening yang dipakai untuk Iuran Insidental (diatur di Kas & Rekening)."
            >
              <Select
                value={cashAccountId || FOLLOW_SETTINGS}
                onValueChange={(v) => setCashAccountId(v === FOLLOW_SETTINGS ? '' : v)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={FOLLOW_SETTINGS}>Rekening untuk Iuran Insidental</SelectItem>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <div className="space-y-2 rounded-xl border border-divider p-3">
              <p className="text-sm font-medium text-text">
                Target RT (kosongkan untuk semua RT)
              </p>
              <div className="flex flex-wrap gap-4">
                {rts.map((rt) => {
                  const boxId = `levy-rt-${rt.id}`;
                  const checked = selectedRts.includes(rt.id);
                  return (
                    <div key={rt.id} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        id={boxId}
                        checked={checked}
                        onCheckedChange={(next) => {
                          setSelectedRts((prev) =>
                            next ? [...prev, rt.id] : prev.filter((id) => id !== rt.id),
                          );
                        }}
                      />
                      <label htmlFor={boxId} className="cursor-pointer">
                        {rtLabel(rt)}
                      </label>
                    </div>
                  );
                })}
              </div>
            </div>

            <p className="text-sm text-text-muted">
              Tersimpan sebagai draf: belum ada tagihan dan belum ada pemberitahuan ke warga.
            </p>

            <Button type="submit" size="lg" className="w-full" loading={saving}>
              Simpan Draf
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={toPublish !== null}
        onOpenChange={(next) => {
          if (!next && !acting) setToPublish(null);
        }}
        title={`Terbitkan ${toPublish?.name ?? 'iuran'}?`}
        description={
          toPublish
            ? previewHouses === undefined
              ? 'Menghitung jumlah rumah…'
              : t('billing.levy.preview', {
                  amount: formatRupiah(toPublish.amount),
                  houses: previewHouses,
                  audience: audienceText(toPublish),
                  total: formatRupiah(toPublish.amount * previewHouses),
                })
            : ''
        }
        confirmLabel="Terbitkan"
        loading={acting}
        onConfirm={() => void handlePublish()}
      />

      <ConfirmDialog
        open={toDiscard !== null}
        onOpenChange={(next) => {
          if (!next && !acting) setToDiscard(null);
        }}
        title={`Hapus draf ${toDiscard?.name ?? 'iuran'}?`}
        description="Draf ini tidak akan diterbitkan. Belum ada tagihan yang dibuat, jadi tidak ada warga yang terpengaruh."
        confirmLabel="Hapus draf"
        variant="destructive"
        loading={acting}
        onConfirm={() => void handleDiscard()}
      />
    </div>
  );
}
