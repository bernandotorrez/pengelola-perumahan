import imageCompression from 'browser-image-compression';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, CalendarPlus, Check, CheckCircle2, Copy, Receipt } from '@/components/icons';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { FileUpload } from '@/components/ui/file-upload';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDate, formatRupiah } from '@/lib/format';
import { CancelAdvanceBillButton } from './CancelAdvanceBillButton';
import { InstallmentPicker, FULL_PAYMENT, chosenAmount, type InstallmentChoice } from './InstallmentPicker';
import { InstallmentProgress } from './InstallmentProgress';
import { billRemaining, type InstallmentSettings } from './installments';
import {
  createAdvanceBills,
  getPaymentSettings,
  listBillDestinations,
  listDestinationCashAccounts,
  listMyBillingUnits,
  listUnitBills,
  submitPayment,
  uploadPaymentProof,
} from './api';

function todayJakartaIso(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

export function PayBillsWizardPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  const estateId = claims?.estate_id ?? '';

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submittedId, setSubmittedId] = useState<string | null>(null);
  // The amount at the moment of sending: once the bills turn pending, the form total drops to zero.
  const [sentAmount, setSentAmount] = useState(0);
  const [paymentId] = useState(() => crypto.randomUUID());

  const unitsQuery = useQuery({ queryKey: ['billing', 'my-units'], queryFn: listMyBillingUnits });
  const preferredIds = claims?.occupied_unit_ids?.length
    ? claims.occupied_unit_ids
    : (claims?.owned_unit_ids ?? []);
  const myUnits = (unitsQuery.data ?? []).filter(
    (u) => preferredIds.length === 0 || preferredIds.includes(u.id),
  );
  const [unitDraft, setUnitDraft] = useState<string | null>(null);
  const activeUnitId = unitDraft ?? myUnits[0]?.id ?? '';

  const billsQuery = useQuery({
    queryKey: ['billing', 'unit-bills', activeUnitId],
    queryFn: () => listUnitBills(activeUnitId),
    enabled: Boolean(activeUnitId),
  });
  const destinationsQuery = useQuery({
    queryKey: ['billing', 'destinations'],
    queryFn: listDestinationCashAccounts,
  });
  const billDestinationsQuery = useQuery({
    queryKey: ['billing', 'bill-destinations', activeUnitId],
    queryFn: () => listBillDestinations(activeUnitId),
    enabled: Boolean(activeUnitId),
  });
  const settingsQuery = useQuery({
    queryKey: ['billing', 'pay-settings'],
    queryFn: getPaymentSettings,
  });

  const unpaidBills = useMemo(
    () =>
      (billsQuery.data ?? [])
        .filter((b) => b.status === 'unpaid')
        .sort((a, b) => (a.period ?? a.due_date).localeCompare(b.period ?? b.due_date)),
    [billsQuery.data],
  );

  const destinations = destinationsQuery.data ?? [];
  const defaultDest =
    settingsQuery.data?.default_payment_cash_account_id ?? destinations[0]?.id ?? '';
  const destinationByBill = useMemo(
    () => billDestinationsQuery.data ?? new Map<string, string>(),
    [billDestinationsQuery.data],
  );
  const accountOf = (billId: string): string => destinationByBill.get(billId) ?? defaultDest;

  // Unpaid bills grouped by the account they are paid to, the oldest bill's group first. With one account
  // (the usual case) this is a single group and the page behaves as it always did.
  const billGroups = useMemo(() => {
    const groups: Array<{ accountId: string; bills: typeof unpaidBills }> = [];
    for (const bill of unpaidBills) {
      const accountId = destinationByBill.get(bill.id) ?? defaultDest;
      const group = groups.find((g) => g.accountId === accountId);
      if (group) group.bills.push(bill);
      else groups.push({ accountId, bills: [bill] });
    }
    return groups;
  }, [unpaidBills, destinationByBill, defaultDest]);
  const hasSeveralAccounts = billGroups.length > 1;

  const [selectedIdsDraft, setSelectedIdsDraft] = useState<string[] | null>(null);
  const selectedIds = selectedIdsDraft ?? (billGroups[0]?.bills ?? []).map((b) => b.id);
  const selectedBills = unpaidBills.filter((b) => selectedIds.includes(b.id));
  const selectedTotal = selectedBills.reduce((acc, b) => acc + billRemaining(b), 0);

  // Installments: one bill at a time, and only where the estate turned them on.
  const installmentSettings: InstallmentSettings = {
    enabled: Boolean(settingsQuery.data?.installments_enabled),
    minAmount: settingsQuery.data?.installment_min_amount ?? 10000,
    maxCount: settingsQuery.data?.installment_max_count ?? 12,
  };
  const [installmentChoice, setInstallmentChoice] = useState<InstallmentChoice>(FULL_PAYMENT);
  const singleBill = selectedBills.length === 1 ? selectedBills[0] : null;
  const installmentActive =
    installmentSettings.enabled && singleBill !== null && installmentChoice.mode !== 'full';
  const partAmount = singleBill
    ? chosenAmount(installmentChoice, billRemaining(singleBill), installmentSettings)
    : null;
  const payAmount = installmentActive ? (partAmount ?? 0) : selectedTotal;

  const [cashAccountDraft, setCashAccountDraft] = useState<string | null>(null);
  // The account the selected bills are paid to. Bills share one transfer, so they share one account; a bill
  // the estate never gave an account falls back to the main one, as before.
  const selectedBillAccount = selectedBills[0] ? (destinationByBill.get(selectedBills[0].id) ?? null) : null;
  const activeCashAccountId = selectedBillAccount ?? cashAccountDraft ?? defaultDest;
  const activeDestination =
    destinations.find((d) => d.id === activeCashAccountId) ?? destinations[0] ?? null;

  const [copiedAcc, setCopiedAcc] = useState(false);
  const [advanceMonths, setAdvanceMonths] = useState('1');
  const [creatingAdvance, setCreatingAdvance] = useState(false);

  const [files, setFiles] = useState<File[]>([]);
  const [transferDate, setTransferDate] = useState(todayJakartaIso());
  const [senderBank, setSenderBank] = useState('');
  // The amount is fixed to the selected bills. A free amount let a resident declare Rp 90.000 for a
  // Rp 150.000 bill, which the AI then called valid and the treasurer could not approve. To pay more, the
  // resident adds advance bills instead.
  const transferAmount = payAmount;
  const [submitting, setSubmitting] = useState(false);

  async function handleCopyAccountNumber(accNo: string) {
    try {
      await navigator.clipboard.writeText(accNo);
      setCopiedAcc(true);
      toast.success('Nomor rekening disalin.');
      setTimeout(() => setCopiedAcc(false), 2000);
    } catch {
      toast.error('Tidak dapat menyalin nomor rekening.');
    }
  }

  async function handleAddAdvanceBills() {
    if (!activeUnitId) return;
    setCreatingAdvance(true);
    try {
      const created = await createAdvanceBills(activeUnitId, Number(advanceMonths));
      toast.success(
        created.length > 0
          ? `${created.length} tagihan bulan mendatang ditambahkan.`
          : 'Tidak ada tagihan bulan mendatang yang perlu dibuat: bulan-bulan itu sudah ditagih atau dibebaskan dari semua komponen.',
      );
      // Advance bills are IPL; with several accounts they may not share the account of the current selection.
      const createdIds = created.map((b) => b.id);
      setSelectedIdsDraft(hasSeveralAccounts ? createdIds : [...selectedIds, ...createdIds]);
      await queryClient.invalidateQueries({ queryKey: ['billing', 'unit-bills', activeUnitId] });
      await queryClient.invalidateQueries({ queryKey: ['billing', 'bill-destinations', activeUnitId] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setCreatingAdvance(false);
    }
  }

  async function prepareUploadFile(file: File): Promise<File> {
    if (!file.type.startsWith('image/') || file.size <= 900 * 1024) {
      return file;
    }
    try {
      const compressed = await imageCompression(file, {
        maxSizeMB: 1,
        maxWidthOrHeight: 1600,
        useWebWorker: false,
      });
      return new File([compressed], file.name, { type: compressed.type || file.type });
    } catch {
      return file;
    }
  }

  async function handleSubmitProof(e: React.FormEvent) {
    e.preventDefault();
    if (!estateId || !activeUnitId || selectedBills.length === 0) return;
    if (files.length === 0) {
      toast.error('Unggah minimal 1 bukti transfer.');
      return;
    }
    if (!transferAmount || transferAmount <= 0) {
      toast.error('Nominal transfer tidak valid.');
      return;
    }

    setSubmitting(true);
    try {
      const paths: string[] = [];
      for (const file of files) {
        const prepared = await prepareUploadFile(file);
        const path = await uploadPaymentProof(estateId, activeUnitId, paymentId, prepared);
        paths.push(path);
      }

      const id = await submitPayment({
        paymentId,
        unitId: activeUnitId,
        billIds: selectedBills.map((b) => b.id),
        amount: transferAmount,
        transferDate,
        senderBank,
        proofPaths: paths,
        cashAccountId: activeCashAccountId || undefined,
        allocations:
          installmentActive && singleBill
            ? [{ billId: singleBill.id, amount: transferAmount }]
            : undefined,
        plan:
          installmentActive && installmentChoice.mode !== 'full'
            ? {
                mode: installmentChoice.mode,
                count: installmentChoice.mode === 'fixed' ? installmentChoice.count : undefined,
              }
            : undefined,
      });

      setSentAmount(transferAmount);
      setSubmittedId(id);
      toast.success('Bukti transfer terkirim. Bendahara akan memeriksa dalam 1–2 hari.');
      void queryClient.invalidateQueries({ queryKey: ['billing'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSubmitting(false);
    }
  }

  if (submittedId) {
    return (
      <div className="space-y-6">
        <PageHeader title="Bukti Pembayaran Terkirim" />
        <Card>
          <CardContent className="space-y-4 pt-6 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-success-text" aria-hidden="true" />
            <h2 className="text-xl font-bold text-text">Terima Kasih!</h2>
            <p className="text-base text-text-muted">
              Bukti transfer sebesar{' '}
              <strong className="num">
                <Money amount={sentAmount} />
              </strong>{' '}
              telah dikirim. Bendahara akan memverifikasi dan menerbitkan kuitansi resmi.
            </p>
            <div className="flex flex-col justify-center gap-3 sm:flex-row">
              <Button asChild size="lg">
                <Link to="/tagihan/riwayat">Lihat Riwayat Pembayaran</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link to="/tagihan">Kembali ke Tagihan</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link to="/tagihan">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Tagihan</span>
        </Link>
      </Button>

      <PageHeader
        title="Bayar Tagihan IPL"
        subtitle={`Langkah ${step} dari 3 · ${
          step === 1
            ? 'Pilih tagihan'
            : step === 2
              ? 'Transfer ke rekening Paguyuban'
              : 'Unggah bukti transfer'
        }`}
      />

      <ol className="grid grid-cols-3 gap-2 text-xs font-medium" aria-label="Tahapan pembayaran">
        {[
          { num: 1, label: '1. Pilih Tagihan' },
          { num: 2, label: '2. Transfer' },
          { num: 3, label: '3. Unggah Bukti' },
        ].map((item) => (
          <li
            key={item.num}
            aria-current={step === item.num ? 'step' : undefined}
            className={`rounded-[8px] border px-3 py-2 text-center ${
              step === item.num
                ? 'border-action bg-action-soft text-text font-semibold'
                : 'border-divider text-text-muted'
            }`}
          >
            {item.label}
          </li>
        ))}
      </ol>

      {myUnits.length > 1 ? (
        <FormField label="Rumah yang dibayar">
          <Select value={activeUnitId} onValueChange={setUnitDraft}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {myUnits.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  Rumah {u.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
      ) : null}

      {billsQuery.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : step === 1 ? (
        <div className="space-y-4">
          {unpaidBills.length === 0 ? (
            <EmptyState
              icon={<Receipt className="h-6 w-6" aria-hidden="true" />}
              title="Tidak ada tagihan yang perlu dibayar"
              description="Semua tagihan saat ini sudah lunas. Anda tetap bisa membayar di muka untuk bulan mendatang."
            />
          ) : (
            <div className="space-y-5">
              {hasSeveralAccounts ? (
                <p className="rounded-[12px] border border-divider bg-surface-subtle p-3 text-sm text-text-muted">
                  Tagihan ini dibayar ke rekening yang berbeda. Satu kali transfer hanya untuk satu rekening,
                  jadi bayar per kelompok. Memilih tagihan di kelompok lain akan mengganti pilihan Anda.
                </p>
              ) : null}
              {billGroups.map((group) => {
                const account = destinations.find((d) => d.id === group.accountId);
                return (
                  <section
                    key={group.accountId}
                    aria-label={account ? `Dibayar ke ${account.name}` : 'Tagihan'}
                    className="space-y-2.5"
                  >
                    {hasSeveralAccounts ? (
                      <h3 className="text-sm font-semibold text-text">
                        Dibayar ke {account?.name ?? 'rekening pengurus'}
                        {account?.account_number ? (
                          <span className="font-normal text-text-muted">
                            {' '}
                            · {account.bank_name} {account.account_number}
                          </span>
                        ) : null}
                      </h3>
                    ) : null}
                    {group.bills.map((bill) => {
                      const checked = selectedIds.includes(bill.id);
                      const checkboxId = `bill-select-${bill.id}`;
                      return (
                        <div
                          key={bill.id}
                          className="flex min-h-[56px] items-center justify-between gap-3 rounded-[12px] border border-divider bg-surface p-4"
                        >
                          <div className="flex items-center gap-3">
                            <Checkbox
                              id={checkboxId}
                              checked={checked}
                              onCheckedChange={(next) => {
                                if (!next) {
                                  setSelectedIdsDraft(selectedIds.filter((id) => id !== bill.id));
                                  return;
                                }
                                // One transfer goes to one account: picking a bill of another account starts a new selection.
                                const sameAccount = selectedIds.every(
                                  (id) => accountOf(id) === accountOf(bill.id),
                                );
                                setSelectedIdsDraft(sameAccount ? [...selectedIds, bill.id] : [bill.id]);
                              }}
                            />
                            <label htmlFor={checkboxId} className="cursor-pointer">
                              <p className="text-base font-semibold text-text">
                                {bill.description || bill.bill_type.toUpperCase()}
                              </p>
                              <p className="text-sm text-text-muted">
                                Jatuh tempo {formatDate(bill.due_date)}
                              </p>
                              {(bill.paid_amount ?? 0) > 0 ? (
                                <InstallmentProgress amount={bill.amount} paid={bill.paid_amount} />
                              ) : null}
                            </label>
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <span className="num text-base font-bold text-text">
                              <Money amount={billRemaining(bill)} />
                            </span>
                            <StatusBadge
                              domain="bill"
                              value={(bill.paid_amount ?? 0) > 0 ? 'installment' : bill.status}
                            />
                            <CancelAdvanceBillButton bill={bill} />
                          </div>
                        </div>
                      );
                    })}
                  </section>
                );
              })}
            </div>
          )}

          {activeUnitId ? (
            <Card>
              <CardContent className="flex flex-wrap items-end gap-3 pt-4">
                <FormField label="Bayar di muka (bulan berikutnya)">
                  <Select value={advanceMonths} onValueChange={setAdvanceMonths}>
                    <SelectTrigger className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {[1, 2, 3, 6, 12].map((m) => (
                        <SelectItem key={m} value={String(m)}>
                          +{m} bulan
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
                <Button
                  type="button"
                  variant="outline"
                  loading={creatingAdvance}
                  onClick={handleAddAdvanceBills}
                >
                  <CalendarPlus className="h-4 w-4" aria-hidden="true" />
                  <span>Tambahkan Tagihan</span>
                </Button>
              </CardContent>
            </Card>
          ) : null}

          {singleBill ? (
            <InstallmentPicker
              remaining={billRemaining(singleBill)}
              settings={installmentSettings}
              value={installmentChoice}
              onChange={setInstallmentChoice}
            />
          ) : null}

          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-4">
              <div>
                <p className="text-sm text-text-muted">
                  {installmentActive ? 'Dibayar sekarang' : 'Total tagihan dipilih'}
                </p>
                <p className="num text-2xl font-bold text-text">
                  <Money amount={payAmount} />
                </p>
              </div>
              <Button
                type="button"
                size="lg"
                disabled={selectedBills.length === 0 || (installmentActive && partAmount === null)}
                onClick={() => setStep(2)}
              >
                Lanjut ke Info Transfer
              </Button>
            </CardContent>
          </Card>
        </div>
      ) : step === 2 ? (
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Transfer Tepat Sebesar</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="num text-3xl font-bold text-text">
                <Money amount={payAmount} />
              </p>

              {selectedBillAccount === null && destinations.length > 1 ? (
                <FormField label="Pilih rekening tujuan">
                  <Select value={activeCashAccountId} onValueChange={setCashAccountDraft}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {destinations.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {d.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
              ) : null}

              {activeDestination ? (
                <div className="rounded-[12px] border border-divider bg-surface-subtle p-4 space-y-2">
                  <p className="text-sm font-medium text-text-muted">
                    {activeDestination.bank_name || activeDestination.name}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="num text-xl font-bold text-text">
                      {activeDestination.account_number || activeDestination.name}
                    </span>
                    {activeDestination.account_number ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          handleCopyAccountNumber(activeDestination.account_number ?? '')
                        }
                      >
                        {copiedAcc ? (
                          <Check className="h-4 w-4 text-success-text" aria-hidden="true" />
                        ) : (
                          <Copy className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span>{copiedAcc ? 'Disalin' : 'Salin Nomor'}</span>
                      </Button>
                    ) : null}
                  </div>
                  {activeDestination.account_holder ? (
                    <p className="text-sm text-text">a.n. {activeDestination.account_holder}</p>
                  ) : null}
                </div>
              ) : null}

              <p className="text-sm text-text-muted">
                Simpan foto atau PDF bukti transfer, Anda akan mengunggahnya pada langkah
                berikutnya.
              </p>

              <div className="flex flex-col gap-2 sm:flex-row">
                <Button type="button" variant="outline" size="lg" onClick={() => setStep(1)}>
                  Kembali
                </Button>
                <Button type="button" size="lg" className="sm:flex-1" onClick={() => setStep(3)}>
                  Saya Sudah Transfer
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <form onSubmit={handleSubmitProof} className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Unggah Bukti Transfer</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField label="Bukti transfer (foto/PDF, maks. 3 file · 5 MB)" required>
                <FileUpload
                  accept={['image/jpeg', 'image/png', 'image/webp', 'application/pdf']}
                  maxBytes={5 * 1024 * 1024}
                  maxFiles={3}
                  capture
                  value={files}
                  onChange={setFiles}
                />
              </FormField>

              <div className="space-y-2">
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label="Nominal yang ditransfer" required>
                    <Input readOnly value={formatRupiah(transferAmount)} className="num font-semibold" />
                  </FormField>

                  <FormField label="Tanggal transfer" required>
                    <Input
                      type="date"
                      value={transferDate}
                      onChange={(e) => setTransferDate(e.target.value)}
                      required
                    />
                  </FormField>
                </div>
                <p className="text-sm text-text-muted">
                  {installmentActive
                    ? t('installments.amountHint')
                    : 'Sesuai tagihan yang dipilih. Untuk membayar lebih, tambahkan tagihan bulan berikutnya.'}
                </p>
              </div>

              <FormField label="Bank / dompet digital pengirim (opsional)">
                <Input
                  value={senderBank}
                  onChange={(e) => setSenderBank(e.target.value)}
                  placeholder="Contoh: BRI / BCA / Mandiri / QRIS"
                />
              </FormField>

              <div className="flex flex-col gap-2 sm:flex-row">
                <Button type="button" variant="outline" size="lg" onClick={() => setStep(2)}>
                  Kembali
                </Button>
                <Button
                  type="submit"
                  size="lg"
                  className="sm:flex-1"
                  loading={submitting}
                  disabled={files.length === 0}
                >
                  Kirim Bukti Pembayaran
                </Button>
              </div>
            </CardContent>
          </Card>
        </form>
      )}
    </div>
  );
}
