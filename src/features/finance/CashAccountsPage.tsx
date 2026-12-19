import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Building2, CircleCheck, Coins, Lock, Plus, ShieldCheck, Wallet } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import {
  createCashCategory,
  deleteCashAccount,
  getFinanceSettings,
  listCashAccounts,
  listCashBalances,
  listCashCategories,
  saveCashAccount,
  toggleCashCategoryActive,
  updateFinanceSettings,
  type CashAccountRow,
  type CashAccountType,
  type CashDirection,
} from './api';

const FOLLOW_MAIN_ACCOUNT = '__main__';

export function CashAccountsPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  const estateId = claims?.estate_id ?? '';

  const accountsQuery = useQuery({ queryKey: ['finance', 'accounts'], queryFn: listCashAccounts });
  const balancesQuery = useQuery({ queryKey: ['finance', 'balances'], queryFn: listCashBalances });
  const categoriesQuery = useQuery({
    queryKey: ['finance', 'categories'],
    queryFn: listCashCategories,
  });
  const settingsQuery = useQuery({
    queryKey: ['finance', 'settings'],
    queryFn: getFinanceSettings,
  });

  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<CashAccountRow | null>(null);
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<CashAccountType>('bank');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [isDest, setIsDest] = useState(false);
  const [isActiveAcc, setIsActiveAcc] = useState(true);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletingAcc, setDeletingAcc] = useState(false);
  const [openingBalance, setOpeningBalance] = useState<number | null>(0);
  const [openingDate, setOpeningDate] = useState('2026-01-01');
  const [savingAcc, setSavingAcc] = useState(false);

  const [catName, setCatName] = useState('');
  const [catDirection, setCatDirection] = useState<CashDirection>('out');
  const [savingCat, setSavingCat] = useState(false);

  const [dueDayDraft, setDueDayDraft] = useState<string | null>(null);
  const [defaultPaymentAccountDraft, setDefaultPaymentAccountDraft] = useState<string | null>(null);
  const [iplAccountDraft, setIplAccountDraft] = useState<string | null>(null);
  const [levyAccountDraft, setLevyAccountDraft] = useState<string | null>(null);
  const [uniqueCodeDraft, setUniqueCodeDraft] = useState<boolean | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const dueDay = dueDayDraft ?? String(settingsQuery.data?.ipl_due_day ?? 10);
  const defaultPaymentAccountId =
    defaultPaymentAccountDraft ?? settingsQuery.data?.default_payment_cash_account_id ?? '';
  // '' means "follow the main account": the bill type has no account of its own.
  const iplAccountId = iplAccountDraft ?? settingsQuery.data?.ipl_payment_cash_account_id ?? '';
  const levyAccountId = levyAccountDraft ?? settingsQuery.data?.levy_payment_cash_account_id ?? '';
  const uniqueCodeEnabled =
    uniqueCodeDraft ?? (settingsQuery.data?.unique_code_enabled ?? false);

  function openNewAccount() {
    setEditingAccount(null);
    setAccName('');
    setAccType('bank');
    setBankName('');
    setAccountNumber('');
    setAccountHolder('');
    setIsDest(false);
    setIsActiveAcc(true);
    setOpeningBalance(0);
    setOpeningDate('2026-01-01');
    setAccountDialogOpen(true);
  }

  function openEditAccount(acc: CashAccountRow) {
    setEditingAccount(acc);
    setAccName(acc.name);
    setAccType(acc.type);
    setBankName(acc.bank_name ?? '');
    setAccountNumber(acc.account_number ?? '');
    setAccountHolder(acc.account_holder ?? '');
    setIsDest(acc.is_payment_destination);
    setIsActiveAcc(acc.is_active);
    setOpeningBalance(acc.opening_balance);
    setOpeningDate(acc.opening_date);
    setAccountDialogOpen(true);
  }

  async function handleSaveAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!estateId || !accName.trim()) return;
    if (accType === 'bank' && (!bankName.trim() || !accountNumber.trim())) {
      toast.error('Nama bank dan nomor rekening wajib diisi untuk akun bank.');
      return;
    }

    setSavingAcc(true);
    try {
      await saveCashAccount({
        id: editingAccount?.id,
        estateId,
        name: accName,
        type: accType,
        bankName,
        accountNumber,
        accountHolder,
        isPaymentDestination: isDest,
        openingBalance: openingBalance ?? 0,
        openingDate,
        isActive: isActiveAcc,
      });
      toast.success(editingAccount ? 'Akun kas diperbarui.' : 'Akun kas baru ditambahkan.');
      setAccountDialogOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSavingAcc(false);
    }
  }

  async function handleDeleteAccount() {
    if (!editingAccount) return;
    setDeletingAcc(true);
    try {
      await deleteCashAccount(editingAccount.id);
      toast.success('Akun kas dihapus.');
      setConfirmDelete(false);
      setAccountDialogOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['finance'] });
      void queryClient.invalidateQueries({ queryKey: ['billing'] });
    } catch (err: unknown) {
      setConfirmDelete(false);
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setDeletingAcc(false);
    }
  }

  async function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!estateId || !catName.trim()) return;
    setSavingCat(true);
    try {
      await createCashCategory({ estateId, direction: catDirection, name: catName });
      toast.success('Kategori kas ditambahkan.');
      setCatName('');
      void queryClient.invalidateQueries({ queryKey: ['finance', 'categories'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSavingCat(false);
    }
  }

  async function handleToggleCategory(id: string, nextActive: boolean) {
    try {
      await toggleCashCategoryActive(id, nextActive);
      toast.success('Status kategori diperbarui.');
      void queryClient.invalidateQueries({ queryKey: ['finance', 'categories'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await updateFinanceSettings({
        ipl_due_day: Number(dueDay),
        unique_code_enabled: uniqueCodeEnabled,
        default_payment_cash_account_id: defaultPaymentAccountId || null,
        ipl_payment_cash_account_id: iplAccountId || null,
        levy_payment_cash_account_id: levyAccountId || null,
      });
      toast.success('Pengaturan keuangan disimpan.');
      setDueDayDraft(null);
      setDefaultPaymentAccountDraft(null);
      setIplAccountDraft(null);
      setLevyAccountDraft(null);
      setUniqueCodeDraft(null);
      void queryClient.invalidateQueries({ queryKey: ['finance', 'settings'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSavingSettings(false);
    }
  }

  const balanceMap = new Map(
    (balancesQuery.data ?? []).map((b) => [b.cash_account_id, b.balance ?? 0]),
  );
  const accounts = accountsQuery.data ?? [];
  const categories = categoriesQuery.data ?? [];
  const activeAccounts = accounts.filter((a) => a.is_active);
  const destinationAccounts = activeAccounts.filter((a) => a.is_payment_destination);
  // What each account receives, from the saved settings: a bill type without its own account follows the main one.
  const savedDefaultId = settingsQuery.data?.default_payment_cash_account_id ?? null;
  const savedIplId = settingsQuery.data?.ipl_payment_cash_account_id ?? savedDefaultId;
  const savedLevyId = settingsQuery.data?.levy_payment_cash_account_id ?? savedDefaultId;
  const totalBalance = activeAccounts.reduce(
    (sum, a) => sum + (balanceMap.get(a.id) ?? a.opening_balance),
    0,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kas & Rekening"
        subtitle="Kelola kas tunai, rekening transfer warga, kategori, dan batas persetujuan pengeluaran."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/admin/kas/transaksi">Buku Kas Harian</Link>
            </Button>
            <Button type="button" size="sm" onClick={openNewAccount}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Tambah Kas / Rekening</span>
            </Button>
          </div>
        }
      />

      {accountsQuery.isSuccess && accounts.length > 0 ? (
        <StatGrid>
          {/* A single account already shows its balance on its own card. */}
          {activeAccounts.length > 1 ? (
            <StatCard
              label="Total saldo kas aktif"
              value={<Money amount={totalBalance} />}
              icon={Coins}
              tone="success"
            />
          ) : null}
          <StatCard label="Akun kas aktif" value={activeAccounts.length} icon={Wallet} />
          <StatCard
            label="Tujuan pembayaran warga"
            value={activeAccounts.filter((a) => a.is_payment_destination).length}
            icon={ShieldCheck}
            tone="info"
          />
          <StatCard
            label="Kategori aktif"
            value={categories.filter((c) => c.is_active).length}
            icon={CircleCheck}
            tone="neutral"
          />
        </StatGrid>
      ) : null}

      {accountsQuery.isLoading ? (
        <Skeleton className="h-36 w-full" />
      ) : accounts.length === 0 ? (
        <EmptyState
          icon={<Wallet className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada akun kas"
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {accounts.map((acc) => (
            <Card key={acc.id}>
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {acc.type === 'bank' ? (
                      <Building2 className="h-5 w-5 text-action" aria-hidden="true" />
                    ) : (
                      <Wallet className="h-5 w-5 text-action" aria-hidden="true" />
                    )}
                    <CardTitle className="text-base">{acc.name}</CardTitle>
                  </div>
                  {acc.is_payment_destination ? (
                    <div className="flex flex-wrap justify-end gap-1">
                      {acc.is_active && acc.id === savedIplId ? (
                        <span className="rounded-full bg-info-soft px-2 py-0.5 text-xs font-semibold text-info-text">
                          Iuran IPL
                        </span>
                      ) : null}
                      {acc.is_active && acc.id === savedLevyId ? (
                        <span className="rounded-full bg-info-soft px-2 py-0.5 text-xs font-semibold text-info-text">
                          Iuran Insidental
                        </span>
                      ) : null}
                      {acc.id !== savedIplId && acc.id !== savedLevyId ? (
                        <span className="rounded-full bg-info-soft px-2 py-0.5 text-xs font-semibold text-info-text">
                          Tujuan Bayar
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="num text-2xl font-bold text-text">
                  <Money amount={balanceMap.get(acc.id) ?? acc.opening_balance} />
                </p>
                {acc.type === 'bank' ? (
                  <p className="text-sm text-text-muted">
                    {acc.bank_name} · {acc.account_number}
                    {acc.account_holder ? ` (${acc.account_holder})` : ''}
                  </p>
                ) : (
                  <p className="text-sm text-text-muted">Kas tunai bendahara</p>
                )}
                <Button type="button" size="sm" variant="outline" onClick={() => openEditAccount(acc)}>
                  Ubah Akun
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <DataPanel title="Pengaturan Keuangan">
          <div>
            <form onSubmit={handleSaveSettings} className="space-y-4">
              <FormField label="Tanggal jatuh tempo IPL (1–28)" required>
                <Input
                  type="number"
                  min={1}
                  max={28}
                  value={dueDay}
                  onChange={(e) => setDueDayDraft(e.target.value)}
                />
              </FormField>

              <div className="rounded-xl border border-divider p-3 text-sm">
                <p className="font-medium text-text">Persetujuan pengeluaran</p>
                <p className="mt-1 text-text-muted">
                  Siapa yang menyetujui pengeluaran, dan di atas nominal berapa, diatur di Matriks Persetujuan.
                </p>
                <Link
                  to="/admin/pengaturan/persetujuan"
                  className="mt-2 inline-block font-semibold text-action underline"
                >
                  Buka Matriks Persetujuan
                </Link>
              </div>

              <FormField
                label="Rekening utama pembayaran warga"
                hint="Dipakai untuk jenis iuran yang belum punya rekening sendiri di bawah."
              >
                <Select
                  value={defaultPaymentAccountId}
                  onValueChange={setDefaultPaymentAccountDraft}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Pilih rekening tujuan" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts
                      .filter((a) => a.is_active)
                      .map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </FormField>

              <FormField
                label="Rekening untuk Iuran IPL bulanan"
                hint="Warga yang membayar IPL diarahkan transfer ke rekening ini."
              >
                <Select
                  value={iplAccountId || FOLLOW_MAIN_ACCOUNT}
                  onValueChange={(v) => setIplAccountDraft(v === FOLLOW_MAIN_ACCOUNT ? '' : v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={FOLLOW_MAIN_ACCOUNT}>Ikuti rekening utama</SelectItem>
                    {destinationAccounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              <FormField
                label="Rekening untuk Iuran Insidental"
                hint="Bisa diganti per iuran saat membuat iuran insidental."
              >
                <Select
                  value={levyAccountId || FOLLOW_MAIN_ACCOUNT}
                  onValueChange={(v) => setLevyAccountDraft(v === FOLLOW_MAIN_ACCOUNT ? '' : v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={FOLLOW_MAIN_ACCOUNT}>Ikuti rekening utama</SelectItem>
                    {destinationAccounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormField>

              <div className="flex items-center justify-between rounded-xl border border-divider px-3 py-2 text-sm">
                <label htmlFor="unique-code-toggle" className="cursor-pointer font-medium">
                  Aktifkan kode unik transfer (otomatis jadi deposit warga)
                </label>
                <Switch
                  id="unique-code-toggle"
                  checked={uniqueCodeEnabled}
                  onCheckedChange={setUniqueCodeDraft}
                />
              </div>

              <Button type="submit" loading={savingSettings}>
                Simpan Pengaturan
              </Button>
            </form>
          </div>
        </DataPanel>

        <DataPanel
          title="Kategori Pemasukan & Pengeluaran"
          count={categories.length}
          className="self-start"
        >
          <div className="space-y-4">
            <form onSubmit={handleAddCategory} className="flex flex-wrap gap-2">
              <Select
                value={catDirection}
                onValueChange={(v) => setCatDirection(v as CashDirection)}
              >
                <SelectTrigger className="w-36" aria-label="Jenis kategori">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="in">Pemasukan</SelectItem>
                  <SelectItem value="out">Pengeluaran</SelectItem>
                </SelectContent>
              </Select>
              <Input
                className="min-w-[12rem] flex-1"
                placeholder="Nama kategori baru"
                aria-label="Nama kategori baru"
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
              />
              <Button type="submit" loading={savingCat}>
                Tambah
              </Button>
            </form>

            <div {...scrollRegionProps('Tabel kategori kas', 'max-h-72 overflow-y-auto')}>
              <table className="sp-table sp-table--stack">
                <thead>
                  <tr>
                    <th scope="col">Kategori</th>
                    <th scope="col">Jenis</th>
                    <th scope="col">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {categories.map((cat) => (
                    <tr key={cat.id}>
                      <td data-label="Kategori" className="font-medium text-text">
                        {cat.name}
                      </td>
                      <td data-label="Jenis" className="text-sm text-text-muted">
                        ({cat.direction === 'in' ? 'Masuk' : 'Keluar'})
                      </td>
                      <td data-label="Aksi">
                        {cat.is_system ? (
                          <span className="inline-flex items-center gap-1 text-xs text-text-muted">
                            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                            Sistem
                          </span>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => handleToggleCategory(cat.id, !cat.is_active)}
                          >
                            {cat.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </DataPanel>
      </div>

      <Dialog open={accountDialogOpen} onOpenChange={setAccountDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editingAccount ? 'Ubah Akun Kas' : 'Tambah Akun Kas / Rekening'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveAccount} className="space-y-4">
            <FormField label="Nama akun" required>
              <Input value={accName} onChange={(e) => setAccName(e.target.value)} required />
            </FormField>

            <FormField label="Tipe">
              <Select
                value={accType}
                disabled={Boolean(editingAccount)}
                onValueChange={(v) => setAccType(v as CashAccountType)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="bank">Rekening Bank</SelectItem>
                  <SelectItem value="cash">Kas Tunai</SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            {accType === 'bank' ? (
              <>
                <FormField label="Nama bank" required>
                  <Input value={bankName} onChange={(e) => setBankName(e.target.value)} required />
                </FormField>
                <FormField label="Nomor rekening" required>
                  <Input
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                    required
                  />
                </FormField>
                <FormField label="Atas nama">
                  <Input
                    value={accountHolder}
                    onChange={(e) => setAccountHolder(e.target.value)}
                  />
                </FormField>
              </>
            ) : null}

            {!editingAccount ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Saldo awal">
                  <MoneyInput value={openingBalance} onValueChange={setOpeningBalance} />
                </FormField>
                <FormField label="Tanggal saldo awal" required>
                  <Input
                    type="date"
                    value={openingDate}
                    onChange={(e) => setOpeningDate(e.target.value)}
                    required
                  />
                </FormField>
              </div>
            ) : null}

            <div className="flex items-center justify-between rounded-xl border border-divider px-3 py-2 text-sm">
              <label htmlFor="acc-dest" className="cursor-pointer font-medium">
                Tampilkan sebagai tujuan transfer warga
              </label>
              <Switch id="acc-dest" checked={isDest} onCheckedChange={setIsDest} />
            </div>

            {editingAccount ? (
              <div className="flex items-center justify-between rounded-xl border border-divider px-3 py-2 text-sm">
                <label htmlFor="acc-active" className="cursor-pointer font-medium">
                  Akun aktif (matikan bila tidak dipakai lagi tapi punya riwayat)
                </label>
                <Switch id="acc-active" checked={isActiveAcc} onCheckedChange={setIsActiveAcc} />
              </div>
            ) : null}

            <Button type="submit" size="lg" className="w-full" loading={savingAcc}>
              Simpan Akun Kas
            </Button>

            {editingAccount ? (
              <div className="space-y-2 border-t border-divider pt-3">
                <p className="text-sm text-text-muted">
                  Akun hanya bisa dihapus bila saldo awalnya Rp 0 dan belum pernah dipakai: tanpa transaksi, pembayaran
                  warga, iuran insidental, atau pengaturan rekening. Selain itu, nonaktifkan saja.
                </p>
                <Button
                  type="button"
                  variant="destructive"
                  className="w-full"
                  onClick={() => setConfirmDelete(true)}
                >
                  Hapus Akun
                </Button>
              </div>
            ) : null}
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Hapus akun kas?"
        description={`Akun "${editingAccount?.name ?? ''}" akan dihapus permanen dan tidak bisa dikembalikan. Penghapusan ditolak bila akun sudah punya saldo atau riwayat.`}
        confirmLabel="Hapus"
        variant="destructive"
        loading={deletingAcc}
        onConfirm={() => void handleDeleteAccount()}
      />
    </div>
  );
}
