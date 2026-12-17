import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  ArrowRightLeft,
  Ban,
  Check,
  Clock,
  Plus,
  Receipt,
  TrendingDown,
  TrendingUp,
  X,
} from '@/components/icons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { PaginationBar } from '@/components/common/PaginationBar';
import { StatusBadge } from '@/components/common/StatusBadge';
import { usePageState } from '@/components/common/usePageState';
import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { FilterBar } from '@/components/dashboard/FilterBar';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FileUpload } from '@/components/ui/file-upload';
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
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { hasAnyRole } from '@/lib/permissions';
import {
  decideCashTransaction,
  listCashAccounts,
  getCashTxSummary,
  listCashCategories,
  listCashTransactionsPage,
  recordCashTransaction,
  transferBetweenCashAccounts,
  uploadCashTxAttachment,
  voidCashTransaction,
  type CashDirection,
} from './api';

export function CashTransactionsPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  const estateId = claims?.estate_id ?? '';
  const canEdit = hasAnyRole(claims, ['bendahara', 'super_admin']);
  // Who really may approve is set by the approval matrix and checked on the server; this only hides the buttons
  // from roles that can never be approvers.
  const canApprove = hasAnyRole(claims, ['ketua_rw', 'sekretaris', 'bendahara', 'super_admin']);

  const [accFilter, setAccFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const accountsQuery = useQuery({ queryKey: ['finance', 'accounts'], queryFn: listCashAccounts });
  const categoriesQuery = useQuery({
    queryKey: ['finance', 'categories'],
    queryFn: listCashCategories,
  });
  const paging = usePageState(`${accFilter}|${statusFilter}`);
  const txQuery = useQuery({
    queryKey: ['finance', 'transactions', accFilter, statusFilter, paging.page, paging.pageSize],
    queryFn: () =>
      listCashTransactionsPage({ cashAccountId: accFilter, status: statusFilter }, paging.page, paging.pageSize),
    placeholderData: keepPreviousData,
  });
  // The cards cover every transaction that matches the filters, not only the page on screen.
  const summaryQuery = useQuery({
    queryKey: ['finance', 'transactions-summary', accFilter, statusFilter],
    queryFn: () => getCashTxSummary({ cashAccountId: accFilter, status: statusFilter }),
  });
  const { clampTo } = paging;
  const txTotal = txQuery.data?.total;
  useEffect(() => {
    if (txTotal !== undefined) clampTo(txTotal);
  }, [txTotal, clampTo]);

  const accounts = (accountsQuery.data ?? []).filter((a) => a.is_active);
  const categories = (categoriesQuery.data ?? []).filter((c) => c.is_active);

  const [addOpen, setAddOpen] = useState(false);
  const [direction, setDirection] = useState<CashDirection>('out');
  const [cashAccountDraft, setCashAccountDraft] = useState('');
  const [categoryDraft, setCategoryDraft] = useState('');
  const [amount, setAmount] = useState<number | null>(null);
  const [trxDate, setTrxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);

  const [transferOpen, setTransferOpen] = useState(false);
  const [fromAcc, setFromAcc] = useState('');
  const [toAcc, setToAcc] = useState('');
  const [transferAmount, setTransferAmount] = useState<number | null>(null);
  const [transferNote, setTransferNote] = useState('');

  const [voidTargetId, setVoidTargetId] = useState<string | null>(null);
  const [voidReason, setVoidReason] = useState('');

  const effectiveAccountId = cashAccountDraft || accounts[0]?.id || '';
  const directionCategories = categories.filter((c) => c.direction === direction && c.code !== 'transfer_in' && c.code !== 'transfer_out');
  const effectiveCategoryId =
    directionCategories.find((c) => c.id === categoryDraft)?.id ??
    directionCategories[0]?.id ??
    '';

  async function handleRecord(e: React.FormEvent) {
    e.preventDefault();
    if (!estateId || !effectiveAccountId || !effectiveCategoryId || !amount || !description.trim()) {
      toast.error('Lengkapi akun kas, kategori, nominal, dan keterangan.');
      return;
    }

    setSaving(true);
    try {
      const paths: string[] = [];
      for (const file of files) {
        const p = await uploadCashTxAttachment(estateId, file);
        paths.push(p);
      }

      await recordCashTransaction({
        cashAccountId: effectiveAccountId,
        categoryId: effectiveCategoryId,
        direction,
        amount,
        trxDate,
        description,
        attachmentPaths: paths,
      });

      toast.success('Transaksi kas tercatat.');
      setAddOpen(false);
      setAmount(null);
      setDescription('');
      setFiles([]);
      await queryClient.invalidateQueries({ queryKey: ['finance'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    const src = fromAcc || accounts[0]?.id || '';
    const dst = toAcc || accounts[1]?.id || '';
    if (!src || !dst || src === dst || !transferAmount) {
      toast.error('Pilih kas asal dan tujuan yang berbeda beserta nominal.');
      return;
    }

    setSaving(true);
    try {
      await transferBetweenCashAccounts({
        fromId: src,
        toId: dst,
        amount: transferAmount,
        trxDate,
        note: transferNote,
      });
      toast.success('Transfer antar kas berhasil dicatat.');
      setTransferOpen(false);
      setTransferAmount(null);
      setTransferNote('');
      await queryClient.invalidateQueries({ queryKey: ['finance'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  async function handleDecide(id: string, approve: boolean) {
    try {
      await decideCashTransaction(id, approve);
      toast.success(approve ? 'Pengeluaran disetujui.' : 'Pengeluaran ditolak.');
      await queryClient.invalidateQueries({ queryKey: ['finance'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    }
  }

  async function handleVoid(e: React.FormEvent) {
    e.preventDefault();
    if (!voidTargetId || !voidReason.trim()) return;
    setSaving(true);
    try {
      await voidCashTransaction(voidTargetId, voidReason);
      toast.success('Transaksi kas di-void.');
      setVoidTargetId(null);
      setVoidReason('');
      await queryClient.invalidateQueries({ queryKey: ['finance'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  const transactions = txQuery.data?.rows ?? [];
  const summary = summaryQuery.data ?? { in_total: 0, out_total: 0, pending_count: 0 };

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link to="/admin/kas">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Kas & Rekening</span>
        </Link>
      </Button>

      <PageHeader
        title="Buku Kas Harian"
        subtitle="Catat pemasukan/pengeluaran kas beserta nota, persetujuan RW, dan transfer antar kas."
        actions={
          canEdit ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setTransferOpen(true)}>
                <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
                <span>Transfer Antar Kas</span>
              </Button>
              <Button type="button" size="sm" onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Catat Transaksi</span>
              </Button>
            </div>
          ) : null
        }
      />

      {txQuery.isSuccess && (txQuery.data?.total ?? 0) > 0 ? (
        <StatGrid className="xl:grid-cols-3">
          <StatCard
            label="Pemasukan tercatat"
            value={<Money amount={summary.in_total} />}
            icon={TrendingUp}
            tone="success"
            hint="Sesuai penyaring di bawah"
          />
          <StatCard
            label="Pengeluaran tercatat"
            value={<Money amount={summary.out_total} />}
            icon={TrendingDown}
            tone="danger"
            hint="Sesuai penyaring di bawah"
          />
          <StatCard
            label="Menunggu persetujuan RW"
            value={summary.pending_count}
            icon={Clock}
            tone="warning"
            hint="Belum masuk saldo kas"
          />
        </StatGrid>
      ) : null}

      <FilterBar label="Saring transaksi kas">
        <Select value={accFilter} onValueChange={setAccFilter}>
          <SelectTrigger aria-label="Filter akun kas">
            <SelectValue placeholder="Semua akun kas" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua Akun Kas</SelectItem>
            {accounts.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {a.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger aria-label="Filter status transaksi">
            <SelectValue placeholder="Semua status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua Status</SelectItem>
            <SelectItem value="posted">Tercatat</SelectItem>
            <SelectItem value="pending_approval">Menunggu Persetujuan RW</SelectItem>
            <SelectItem value="rejected">Ditolak</SelectItem>
            <SelectItem value="void">Dibatalkan (Void)</SelectItem>
          </SelectContent>
        </Select>
      </FilterBar>

      {txQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : transactions.length === 0 ? (
        <EmptyState
          icon={<Receipt className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada transaksi kas"
        />
      ) : (
        <DataPanel title="Transaksi kas" count={txQuery.data?.total ?? 0} flush>
          <div {...scrollRegionProps('Tabel transaksi kas')}>
            <table className="sp-table sp-table--stack">
              <thead>
                <tr>
                  <th scope="col">Tanggal</th>
                  <th scope="col">Kas & Kategori</th>
                  <th scope="col">Keterangan</th>
                  <th scope="col">Nominal</th>
                  <th scope="col">Status</th>
                  <th scope="col">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td data-label="Tanggal" className="whitespace-nowrap">
                      {formatDate(tx.trx_date)}
                    </td>
                    <td data-label="Kas & Kategori">
                      <p className="font-medium text-text">{tx.category_name}</p>
                      <p className="text-xs text-text-muted">{tx.account_name}</p>
                    </td>
                    <td data-label="Keterangan">{tx.description}</td>
                    <td
                      data-label="Nominal"
                      className={`num font-semibold whitespace-nowrap ${
                        tx.direction === 'in' ? 'text-success-text' : 'text-danger-text'
                      }`}
                    >
                      {tx.direction === 'in' ? '+' : '−'}
                      <Money amount={tx.amount} />
                    </td>
                    <td data-label="Status">
                      <StatusBadge domain="cash_tx" value={tx.status} />
                    </td>
                    <td data-label="Aksi">
                      <div className="flex flex-wrap justify-end gap-1.5 md:justify-start">
                        {tx.status === 'pending_approval' && canApprove ? (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              onClick={() => handleDecide(tx.id, true)}
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Setujui</span>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              onClick={() => handleDecide(tx.id, false)}
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Tolak</span>
                            </Button>
                          </>
                        ) : null}
                        {!tx.payment_id &&
                        (tx.status === 'posted' || tx.status === 'pending_approval') &&
                        canEdit ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setVoidTargetId(tx.id)}
                          >
                            <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Void</span>
                          </Button>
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
            total={txQuery.data?.total ?? 0}
            onPageChange={paging.setPage}
            onPageSizeChange={paging.setPageSize}
            loading={txQuery.isPlaceholderData}
          />
                </DataPanel>
      )}

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Catat Transaksi Kas Manual</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleRecord} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Jenis">
                <Select value={direction} onValueChange={(v) => setDirection(v as CashDirection)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="out">Pengeluaran</SelectItem>
                    <SelectItem value="in">Pemasukan</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>

              <FormField label="Tanggal" required>
                <Input
                  type="date"
                  value={trxDate}
                  onChange={(e) => setTrxDate(e.target.value)}
                  required
                />
              </FormField>
            </div>

            <FormField label="Akun kas" required>
              <Select value={effectiveAccountId} onValueChange={setCashAccountDraft}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Kategori" required>
              <Select value={effectiveCategoryId} onValueChange={setCategoryDraft}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {directionCategories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Nominal" required>
              <MoneyInput value={amount} onValueChange={setAmount} />
            </FormField>

            <FormField label="Keterangan transaksi" required>
              <Textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
              />
            </FormField>

            <FormField label="Nota / lampiran (opsional)">
              <FileUpload
                accept={['image/jpeg', 'image/png', 'image/webp', 'application/pdf']}
                maxBytes={10 * 1024 * 1024}
                maxFiles={3}
                value={files}
                onChange={setFiles}
              />
            </FormField>

            <Button type="submit" size="lg" className="w-full" loading={saving}>
              Simpan Transaksi
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Transfer Antar Kas</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleTransfer} className="space-y-4">
            <FormField label="Dari akun kas">
              <Select value={fromAcc || accounts[0]?.id || ''} onValueChange={setFromAcc}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Ke akun kas">
              <Select value={toAcc || accounts[1]?.id || ''} onValueChange={setToAcc}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Nominal transfer" required>
              <MoneyInput value={transferAmount} onValueChange={setTransferAmount} />
            </FormField>
            <FormField label="Catatan (opsional)">
              <Input value={transferNote} onChange={(e) => setTransferNote(e.target.value)} />
            </FormField>
            <Button type="submit" size="lg" className="w-full" loading={saving}>
              Proses Transfer
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(voidTargetId)} onOpenChange={() => setVoidTargetId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Batalkan (Void) Transaksi Kas</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleVoid} className="space-y-4">
            <FormField label="Alasan pembatalan" required>
              <Input
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                required
              />
            </FormField>
            <Button type="submit" variant="destructive" size="lg" className="w-full" loading={saving}>
              Konfirmasi Void
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
