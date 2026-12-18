import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Clock, CreditCard, History, Receipt, Wallet } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { formatDate, formatRupiah } from '@/lib/format';
import { BillBreakdown } from './BillBreakdown';
import { InstallmentProgress } from './InstallmentProgress';
import { billRemaining } from './installments';
import { getUnitBalance, listMyBillingUnits, listUnitBills } from './api';
import { CancelAdvanceBillButton } from './CancelAdvanceBillButton';
import { useBillItems } from './useBillItems';

export function ResidentBillsPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const unitsQuery = useQuery({
    queryKey: ['billing', 'my-units'],
    queryFn: listMyBillingUnits,
  });

  const preferredUnitIds = claims?.occupied_unit_ids?.length
    ? claims.occupied_unit_ids
    : (claims?.owned_unit_ids ?? []);
  const myUnits = (unitsQuery.data ?? []).filter(
    (u) => preferredUnitIds.length === 0 || preferredUnitIds.includes(u.id),
  );

  const [selectedUnitDraft, setSelectedUnitDraft] = useState<string | null>(null);
  const activeUnitId = selectedUnitDraft ?? myUnits[0]?.id ?? '';

  const balanceQuery = useQuery({
    queryKey: ['billing', 'balance', activeUnitId],
    queryFn: () => getUnitBalance(activeUnitId),
    enabled: Boolean(activeUnitId),
  });

  const billsQuery = useQuery({
    queryKey: ['billing', 'unit-bills', activeUnitId],
    queryFn: () => listUnitBills(activeUnitId),
    enabled: Boolean(activeUnitId),
  });

  const balance = balanceQuery.data;
  const bills = billsQuery.data ?? [];
  const billItems = useBillItems(bills.map((b) => b.id));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tagihan IPL & Iuran"
        subtitle="Lihat rincian tagihan, saldo deposit, dan lakukan pembayaran transfer."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm">
              <Link to="/tagihan/riwayat">
                <History className="h-4 w-4" aria-hidden="true" />
                <span>Riwayat Pembayaran</span>
              </Link>
            </Button>
            {activeUnitId ? (
              <Button asChild size="sm">
                <Link to="/tagihan/bayar">
                  <CreditCard className="h-4 w-4" aria-hidden="true" />
                  <span>Bayar Tagihan</span>
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />

      {myUnits.length > 1 ? (
        <div className="max-w-xs">
          <Select value={activeUnitId} onValueChange={setSelectedUnitDraft}>
            <SelectTrigger aria-label="Pilih rumah">
              <SelectValue placeholder="Pilih rumah" />
            </SelectTrigger>
            <SelectContent>
              {myUnits.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  Rumah {u.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}

      {unitsQuery.isLoading || balanceQuery.isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : !activeUnitId ? (
        <EmptyState
          icon={<Receipt className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada rumah terhubung"
          description="Selesaikan verifikasi data keluarga untuk melihat tagihan rumah Anda."
        />
      ) : (
        <>
          <StatGrid className="xl:grid-cols-3">
            <StatCard
              label={`Total Belum Dibayar (${balance?.unpaid_count ?? 0} tagihan)`}
              value={<Money amount={balance?.unpaid_total ?? 0} />}
              icon={Receipt}
              tone="danger"
            />
            <StatCard
              label="Sedang Diverifikasi"
              value={<Money amount={balance?.pending_total ?? 0} />}
              icon={Clock}
              tone="warning"
            />
            {(balance?.installment_bill_count ?? 0) > 0 ? (
              <StatCard
                label={t('installments.statLabel')}
                value={<Money amount={balance?.remaining_total ?? 0} />}
                icon={Receipt}
                tone="warning"
                hint={t('installments.statHint', {
                  count: balance?.installment_bill_count ?? 0,
                  paid: formatRupiah(balance?.paid_in_installments_total ?? 0),
                })}
              />
            ) : null}
            <StatCard
              label="Saldo Deposit Rumah"
              value={<Money amount={balance?.credit_balance ?? 0} />}
              icon={Wallet}
              tone="success"
              className="max-sm:col-span-2"
              hint="Otomatis memotong tagihan bulan berikutnya."
            />
          </StatGrid>

          {(balance?.unpaid_total ?? 0) > 0 ? (
            <Button asChild size="lg" className="w-full sm:w-auto">
              <Link to="/tagihan/bayar">Bayar Tagihan Sekarang</Link>
            </Button>
          ) : null}

          <DataPanel title="Daftar Tagihan" count={bills.length} flush>
            {billsQuery.isLoading ? (
              <div className="p-4">
                <Skeleton className="h-40 w-full" />
              </div>
            ) : bills.length === 0 ? (
              <div className="p-4">
                <EmptyState icon={<Receipt className="size-6" aria-hidden="true" />} title="Belum ada tagihan" />
              </div>
            ) : (
              <ul className="divide-y divide-divider">
                {bills.map((bill) => (
                  <li
                    key={bill.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-text">
                        {bill.description || bill.bill_type.toUpperCase()}
                      </p>
                      <p className="text-sm text-text-muted">Jatuh tempo {formatDate(bill.due_date)}</p>
                      <BillBreakdown items={billItems.get(bill.id) ?? []} />
                      {(bill.paid_amount ?? 0) > 0 && bill.status !== 'paid' ? (
                        <InstallmentProgress amount={bill.amount} paid={bill.paid_amount} />
                      ) : null}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="num text-base font-bold text-text">
                        <Money amount={bill.status === 'paid' ? bill.amount : billRemaining(bill)} />
                      </span>
                      <StatusBadge
                        domain="bill"
                        value={
                          (bill.paid_amount ?? 0) > 0 && bill.status === 'unpaid'
                            ? 'installment'
                            : bill.status
                        }
                      />
                      <CancelAdvanceBillButton bill={bill} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </DataPanel>
        </>
      )}
    </div>
  );
}
