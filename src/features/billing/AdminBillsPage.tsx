import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Banknote, FileCheck2, Receipt, Settings2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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
import { useAuth } from '@/features/auth/useAuth';
import { listCashAccounts } from '@/features/finance/api';
import { toAppError } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { hasAnyRole } from '@/lib/permissions';
import {
  cancelBill,
  decideBillWaiver,
  listAdminBills,
  recordCashPayment,
  requestBillWaiver,
  type AdminBillItem,
  type BillStatus,
} from './api';

export function AdminBillsPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  const canTreasurerAct = hasAnyRole(claims, ['bendahara', 'super_admin']);
  const canRwApproveWaiver = hasAnyRole(claims, ['ketua_rw', 'super_admin']);

  const [statusFilter, setStatusFilter] = useState<BillStatus | 'all'>('all');
  const [periodMonth, setPeriodMonth] = useState('');
  const [unitSearch, setUnitSearch] = useState('');

  const billsQuery = useQuery({
    queryKey: ['billing', 'admin-bills', statusFilter, periodMonth],
    queryFn: () =>
      listAdminBills({
        status: statusFilter,
        period: periodMonth ? `${periodMonth}-01` : undefined,
      }),
  });

  const cashAccountsQuery = useQuery({
    queryKey: ['finance', 'accounts'],
    queryFn: listCashAccounts,
    enabled: canTreasurerAct,
  });

  const [cashDialogBill, setCashDialogBill] = useState<AdminBillItem | null>(null);
  const [cashAmount, setCashAmount] = useState<number | null>(null);
  const [cashAccountId, setCashAccountId] = useState('');
  const [cashNote, setCashNote] = useState('');

  const [reasonAction, setReasonAction] = useState<{
    type: 'waive' | 'cancel' | 'approve_waiver' | 'reject_waiver';
    bill: AdminBillItem;
  } | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = unitSearch.trim().toLowerCase();
    return (billsQuery.data ?? []).filter(
      (b) => !q || b.unit_label.toLowerCase().includes(q),
    );
  }, [billsQuery.data, unitSearch]);

  const activeCashAccounts = (cashAccountsQuery.data ?? []).filter((a) => a.is_active);
  const effectiveCashAccId =
    cashAccountId ||
    activeCashAccounts.find((a) => a.type === 'cash')?.id ||
    activeCashAccounts[0]?.id ||
    '';

  async function handleRecordCash(e: React.FormEvent) {
    e.preventDefault();
    if (!cashDialogBill || !cashAmount || !effectiveCashAccId) return;
    setSaving(true);
    try {
      const rec = await recordCashPayment({
        unitId: cashDialogBill.unit_id,
        billIds: [cashDialogBill.id],
        amount: cashAmount,
        cashAccountId: effectiveCashAccId,
        note: cashNote,
      });
      toast.success(`Pembayaran tunai dicatat. Kuitansi ${rec.number} terbit.`);
      setCashDialogBill(null);
      setCashNote('');
      await queryClient.invalidateQueries({ queryKey: ['billing'] });
      await queryClient.invalidateQueries({ queryKey: ['finance'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  async function handleReasonSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!reasonAction) return;
    if ((reasonAction.type === 'waive' || reasonAction.type === 'cancel') && !reasonText.trim()) {
      toast.error('Alasan wajib diisi.');
      return;
    }

    setSaving(true);
    try {
      if (reasonAction.type === 'waive') {
        await requestBillWaiver(reasonAction.bill.id, reasonText);
        toast.success('Pengajuan pembebasan dikirim ke Ketua RW.');
      } else if (reasonAction.type === 'cancel') {
        await cancelBill(reasonAction.bill.id, reasonText);
        toast.success('Tagihan dibatalkan.');
      } else if (reasonAction.type === 'approve_waiver') {
        await decideBillWaiver(reasonAction.bill.id, true, reasonText);
        toast.success('Pembebasan tagihan disetujui.');
      } else {
        await decideBillWaiver(reasonAction.bill.id, false, reasonText);
        toast.success('Pembebasan ditolak, tagihan kembali belum dibayar.');
      }
      setReasonAction(null);
      setReasonText('');
      await queryClient.invalidateQueries({ queryKey: ['billing'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daftar Tagihan IPL"
        subtitle="Pantau status tagihan, catat pembayaran tunai, pembebasan, atau pembatalan."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/admin/tagihan/tarif">
                <Settings2 className="h-4 w-4" aria-hidden="true" />
                <span>Tarif & Terbitkan</span>
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link to="/admin/tagihan/verifikasi">
                <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                <span>Antrean Verifikasi</span>
              </Link>
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Input
          aria-label="Cari nomor rumah"
          placeholder="Cari rumah (mis. C-12)..."
          value={unitSearch}
          onChange={(e) => setUnitSearch(e.target.value)}
        />
        <Input
          type="month"
          aria-label="Filter bulan periode"
          value={periodMonth}
          onChange={(e) => setPeriodMonth(e.target.value)}
        />
        <Select
          value={statusFilter}
          onValueChange={(v) => setStatusFilter(v as BillStatus | 'all')}
        >
          <SelectTrigger aria-label="Filter status tagihan">
            <SelectValue placeholder="Semua status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua Status</SelectItem>
            <SelectItem value="unpaid">Belum Bayar</SelectItem>
            <SelectItem value="pending_verification">Menunggu Verifikasi</SelectItem>
            <SelectItem value="waiver_pending">Menunggu Pembebasan</SelectItem>
            <SelectItem value="paid">Lunas</SelectItem>
            <SelectItem value="waived">Dibebaskan</SelectItem>
            <SelectItem value="cancelled">Dibatalkan</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {billsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-6 w-6" aria-hidden="true" />}
          title="Tidak ada tagihan yang cocok"
          description="Terbitkan tagihan bulanan dari menu Tarif & Terbitkan."
        />
      ) : (
        <Card>
          <CardContent className="pt-4">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-divider text-text-muted">
                    <th className="py-2 pr-3 font-medium">Rumah</th>
                    <th className="py-2 pr-3 font-medium">RT</th>
                    <th className="py-2 pr-3 font-medium">Keterangan</th>
                    <th className="py-2 pr-3 font-medium">Jatuh Tempo</th>
                    <th className="py-2 pr-3 font-medium">Nominal</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((b) => (
                    <tr key={b.id} className="border-b border-divider last:border-b-0">
                      <td className="py-2.5 pr-3 font-semibold">{b.unit_label}</td>
                      <td className="py-2.5 pr-3">RT {String(b.rt_number).padStart(2, '0')}</td>
                      <td className="py-2.5 pr-3">{b.description || b.bill_type.toUpperCase()}</td>
                      <td className="py-2.5 pr-3">{formatDate(b.due_date)}</td>
                      <td className="num py-2.5 pr-3 font-medium">
                        <Money amount={b.amount} />
                      </td>
                      <td className="py-2.5 pr-3">
                        <StatusBadge domain="bill" value={b.status} />
                      </td>
                      <td className="py-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          {b.status === 'unpaid' && canTreasurerAct ? (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setCashDialogBill(b);
                                  setCashAmount(b.amount);
                                }}
                              >
                                <Banknote className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Bayar Tunai</span>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setReasonAction({ type: 'waive', bill: b })}
                              >
                                Bebaskan
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setReasonAction({ type: 'cancel', bill: b })}
                              >
                                Batalkan
                              </Button>
                            </>
                          ) : null}
                          {b.status === 'waiver_pending' && canRwApproveWaiver ? (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="primary"
                                onClick={() =>
                                  setReasonAction({ type: 'approve_waiver', bill: b })
                                }
                              >
                                Setujui Bebas
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                onClick={() =>
                                  setReasonAction({ type: 'reject_waiver', bill: b })
                                }
                              >
                                Tolak Bebas
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog open={Boolean(cashDialogBill)} onOpenChange={() => setCashDialogBill(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Catat Pembayaran Tunai — {cashDialogBill?.unit_label}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleRecordCash} className="space-y-4">
            <FormField label="Nominal diterima" required>
              <MoneyInput value={cashAmount} onValueChange={setCashAmount} />
            </FormField>
            <FormField label="Masuk ke akun kas" required>
              <Select value={effectiveCashAccId} onValueChange={setCashAccountId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {activeCashAccounts.map((acc) => (
                    <SelectItem key={acc.id} value={acc.id}>
                      {acc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Catatan (opsional)">
              <Input value={cashNote} onChange={(e) => setCashNote(e.target.value)} />
            </FormField>
            <Button type="submit" size="lg" className="w-full" loading={saving}>
              Simpan & Terbitkan Kuitansi
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(reasonAction)} onOpenChange={() => setReasonAction(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {reasonAction?.type === 'waive'
                ? 'Ajukan Pembebasan Tagihan'
                : reasonAction?.type === 'cancel'
                  ? 'Batalkan Tagihan'
                  : reasonAction?.type === 'approve_waiver'
                    ? 'Setujui Pembebasan Tagihan'
                    : 'Tolak Pembebasan Tagihan'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleReasonSubmit} className="space-y-4">
            <FormField
              label="Alasan / catatan"
              required={reasonAction?.type === 'waive' || reasonAction?.type === 'cancel'}
            >
              <Input
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                required={reasonAction?.type === 'waive' || reasonAction?.type === 'cancel'}
              />
            </FormField>
            <Button type="submit" size="lg" className="w-full" loading={saving}>
              Konfirmasi
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
