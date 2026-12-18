import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  Banknote,
  CheckCircle2,
  Clock,
  FileCheck2,
  Receipt,
  Settings2,
  Wallet,
} from '@/components/icons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { PaginationBar } from '@/components/common/PaginationBar';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { usePageState } from '@/components/common/usePageState';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { FilterBar } from '@/components/dashboard/FilterBar';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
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
import { formatDate, formatRupiah } from '@/lib/format';
import { hasAnyRole } from '@/lib/permissions';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import {
  cancelBill,
  decideBillWaiver,
  getBillSummary,
  listAdminBillsPage,
  listOpenBillsForUnit,
  recordCashPayment,
  requestBillWaiver,
  type AdminBillItem,
  type BillStatus,
} from './api';
import { BillBreakdown } from './BillBreakdown';
import { MonthAllocationPicker } from './MonthAllocationPicker';
import { validateAllocationRows, type AllocationRow } from './installments';
import { useBillItems } from './useBillItems';

export function AdminBillsPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  const canTreasurerAct = hasAnyRole(claims, ['bendahara', 'super_admin']);
  // The approval matrix names the approvers and the server enforces it; this hides the buttons from roles that never approve.
  const canRwApproveWaiver = hasAnyRole(claims, ['ketua_rw', 'sekretaris', 'bendahara', 'super_admin']);

  const [statusFilter, setStatusFilter] = useState<BillStatus | 'all'>('all');
  const [periodMonth, setPeriodMonth] = useState('');
  const [unitSearch, setUnitSearch] = useState('');

  const period = periodMonth ? `${periodMonth}-01` : undefined;
  const debouncedSearch = useDebouncedValue(unitSearch);
  const paging = usePageState(`${statusFilter}|${periodMonth}|${debouncedSearch}`);

  const billsQuery = useQuery({
    queryKey: ['billing', 'admin-bills', statusFilter, period, debouncedSearch, paging.page, paging.pageSize],
    queryFn: () =>
      listAdminBillsPage(
        { status: statusFilter, period, search: debouncedSearch },
        paging.page,
        paging.pageSize,
      ),
    placeholderData: keepPreviousData,
  });
  // The cards follow the status and month filters over every matching bill, not the page or the search.
  const summaryQuery = useQuery({
    queryKey: ['billing', 'admin-bills-summary', statusFilter, period],
    queryFn: () => getBillSummary({ status: statusFilter, period }),
  });
  const { clampTo } = paging;
  const billsTotal = billsQuery.data?.total;
  useEffect(() => {
    if (billsTotal !== undefined) clampTo(billsTotal);
  }, [billsTotal, clampTo]);
  const bills = billsQuery.data?.rows ?? [];

  const cashAccountsQuery = useQuery({
    queryKey: ['finance', 'accounts'],
    queryFn: listCashAccounts,
    enabled: canTreasurerAct,
  });

  const [cashDialogBill, setCashDialogBill] = useState<AdminBillItem | null>(null);
  const [cashAmount, setCashAmount] = useState<number | null>(null);
  const [cashAccountId, setCashAccountId] = useState('');
  const [cashNote, setCashNote] = useState('');
  const [cashRows, setCashRows] = useState<AllocationRow[]>([]);
  const openBillsQuery = useQuery({
    queryKey: ['billing', 'open-bills', cashDialogBill?.unit_id],
    queryFn: () => listOpenBillsForUnit(cashDialogBill!.unit_id),
    enabled: Boolean(cashDialogBill),
  });
  const cashOpenBills = openBillsQuery.data ?? [];

  const [reasonAction, setReasonAction] = useState<{
    type: 'waive' | 'cancel' | 'approve_waiver' | 'reject_waiver';
    bill: AdminBillItem;
  } | null>(null);
  const [reasonText, setReasonText] = useState('');
  const [saving, setSaving] = useState(false);

  const billItems = useBillItems(bills.map((b) => b.id));

  const summary = summaryQuery.data;
  const stats = {
    total: summary?.total ?? 0,
    paid: summary?.paid ?? 0,
    unpaidAmount: summary?.unpaid_amount ?? 0,
    pending: summary?.pending ?? 0,
  };

  const activeCashAccounts = (cashAccountsQuery.data ?? []).filter((a) => a.is_active);
  const effectiveCashAccId =
    cashAccountId ||
    activeCashAccounts.find((a) => a.type === 'cash')?.id ||
    activeCashAccounts[0]?.id ||
    '';

  const cashRemaining = cashDialogBill ? cashDialogBill.amount - (cashDialogBill.paid_amount ?? 0) : 0;
  const cashRowsProblem =
    cashRows.length > 0 && cashAmount
      ? validateAllocationRows(
          cashRows,
          cashOpenBills.map((b) => ({ id: b.id, remaining: b.amount - b.paid_amount })),
          cashAmount,
        )
      : null;

  async function handleRecordCash(e: React.FormEvent) {
    e.preventDefault();
    if (!cashDialogBill || !cashAmount || !effectiveCashAccId) return;
    if (cashRows.length > 0 && cashRowsProblem) return;
    setSaving(true);
    try {
      const rec = await recordCashPayment({
        unitId: cashDialogBill.unit_id,
        billIds: cashRows.length > 0 ? cashRows.map((r) => r.billId) : [cashDialogBill.id],
        amount: cashAmount,
        allocations:
          cashRows.length > 0
            ? cashRows.map((r) => ({ billId: r.billId, amount: r.amount ?? 0 }))
            : [{ billId: cashDialogBill.id, amount: Math.min(cashAmount, cashRemaining) }],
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
        toast.success('Pengajuan pembebasan dikirim untuk disetujui.');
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
            {hasAnyRole(claims, ['bendahara', 'ketua_rw', 'super_admin']) ? (
              <Button asChild variant="outline" size="sm">
                <Link to="/admin/tagihan/komponen">
                  <Receipt className="h-4 w-4" aria-hidden="true" />
                  <span>Laporan Komponen</span>
                </Link>
              </Button>
            ) : null}
            <Button asChild size="sm">
              <Link to="/admin/tagihan/verifikasi">
                <FileCheck2 className="h-4 w-4" aria-hidden="true" />
                <span>Antrean Verifikasi</span>
              </Link>
            </Button>
          </div>
        }
      />

      <StatGrid>
        <StatCard
          label="Total tagihan"
          value={stats.total}
          icon={Receipt}
          hint="Sesuai filter bulan"
        />
        <StatCard label="Sudah lunas" value={stats.paid} icon={CheckCircle2} tone="success" />
        <StatCard
          label="Belum dibayar"
          value={<Money amount={stats.unpaidAmount} />}
          icon={Wallet}
          tone="danger"
        />
        <StatCard label="Menunggu proses" value={stats.pending} icon={Clock} tone="warning" />
      </StatGrid>

      <FilterBar label="Cari dan saring tagihan">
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
      </FilterBar>

      {billsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : bills.length === 0 ? (
        <EmptyState
          icon={<Receipt className="size-6" aria-hidden="true" />}
          title="Tidak ada tagihan yang cocok"
          description="Terbitkan tagihan bulanan dari menu Tarif & Terbitkan."
        />
      ) : (
        <DataPanel title="Daftar tagihan" count={billsQuery.data?.total ?? 0} flush>
          <div {...scrollRegionProps('Tabel tagihan')}>
            <table className="sp-table sp-table--stack">
              <thead>
                <tr>
                  <th scope="col">Rumah</th>
                  <th scope="col">RT</th>
                  <th scope="col">Keterangan</th>
                  <th scope="col">Jatuh Tempo</th>
                  <th scope="col">Nominal</th>
                  <th scope="col">Status</th>
                  <th scope="col">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {bills.map((b) => (
                  <tr key={b.id}>
                    <td data-label="Rumah" className="font-semibold">
                      {b.unit_label}
                    </td>
                    <td data-label="RT">RT {String(b.rt_number).padStart(2, '0')}</td>
                    <td data-label="Keterangan">
                      {b.description || b.bill_type.toUpperCase()}
                      <BillBreakdown items={billItems.get(b.id) ?? []} />
                    </td>
                    <td data-label="Jatuh Tempo">{formatDate(b.due_date)}</td>
                    <td data-label="Nominal" className="num font-semibold">
                      <Money amount={b.amount} />
                    </td>
                    <td data-label="Status">
                      <StatusBadge domain="bill" value={b.status} />
                    </td>
                    <td data-label="Aksi">
                      <div className="flex flex-wrap justify-end gap-1.5 md:justify-start">
                        {b.status === 'unpaid' && canTreasurerAct ? (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setCashDialogBill(b);
                                setCashAmount(b.amount - (b.paid_amount ?? 0));
                                setCashRows([]);
                              }}
                            >
                              <Banknote className="size-3.5" aria-hidden="true" />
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
                              onClick={() => setReasonAction({ type: 'approve_waiver', bill: b })}
                            >
                              Setujui Bebas
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              onClick={() => setReasonAction({ type: 'reject_waiver', bill: b })}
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
          <PaginationBar
            page={paging.page}
            pageSize={paging.pageSize}
            total={billsQuery.data?.total ?? 0}
            onPageChange={paging.setPage}
            onPageSizeChange={paging.setPageSize}
            loading={billsQuery.isPlaceholderData}
          />
        </DataPanel>
      )}

      <Dialog open={Boolean(cashDialogBill)} onOpenChange={() => setCashDialogBill(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Catat Pembayaran Tunai — {cashDialogBill?.unit_label}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleRecordCash} className="space-y-4">
            <FormField label="Nominal diterima" required>
              <MoneyInput value={cashAmount} onValueChange={setCashAmount} />
            </FormField>
            {cashDialogBill ? (
              <div className="space-y-2">
                <p className="num text-sm text-text-muted">
                  {t('installments.admin.cashRemaining', { amount: formatRupiah(cashRemaining) })}
                </p>
                {cashRows.length === 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setCashRows([
                        { billId: cashDialogBill.id, amount: Math.min(cashAmount ?? 0, cashRemaining) || null },
                      ])
                    }
                  >
                    {t('installments.admin.editAllocation')}
                  </Button>
                ) : (
                  <>
                    <MonthAllocationPicker
                      rows={cashRows}
                      bills={cashOpenBills}
                      paymentAmount={cashAmount ?? 0}
                      onChange={setCashRows}
                    />
                    <Button type="button" size="sm" variant="ghost" onClick={() => setCashRows([])}>
                      {t('installments.admin.resetAllocation')}
                    </Button>
                  </>
                )}
              </div>
            ) : null}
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
            <Button
              type="submit"
              size="lg"
              className="w-full"
              loading={saving}
              disabled={cashRowsProblem !== null}
            >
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
