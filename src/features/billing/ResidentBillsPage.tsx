import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { CreditCard, History, Receipt, Wallet } from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { formatDate } from '@/lib/format';
import { getUnitBalance, listMyBillingUnits, listUnitBills } from './api';

export function ResidentBillsPage() {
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
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-sm font-medium text-text-muted">
                  Total Belum Dibayar ({balance?.unpaid_count ?? 0} tagihan)
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="num text-2xl font-bold text-text">
                  <Money amount={balance?.unpaid_total ?? 0} />
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-sm font-medium text-text-muted">
                  Sedang Diverifikasi
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="num text-2xl font-bold text-text">
                  <Money amount={balance?.pending_total ?? 0} />
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-1">
                <div className="flex items-center gap-2 text-sm font-medium text-text-muted">
                  <Wallet className="h-4 w-4 text-action" aria-hidden="true" />
                  <span>Saldo Deposit Rumah</span>
                </div>
              </CardHeader>
              <CardContent>
                <p className="num text-2xl font-bold text-text">
                  <Money amount={balance?.credit_balance ?? 0} />
                </p>
                <p className="mt-1 text-xs text-text-muted">
                  Otomatis memotong tagihan bulan berikutnya.
                </p>
              </CardContent>
            </Card>
          </div>

          {(balance?.unpaid_total ?? 0) > 0 ? (
            <Button asChild size="lg" className="w-full sm:w-auto">
              <Link to="/tagihan/bayar">Bayar Tagihan Sekarang</Link>
            </Button>
          ) : null}

          <section aria-labelledby="bill-list-heading" className="space-y-3">
            <h2 id="bill-list-heading" className="text-base font-semibold text-text">
              Daftar Tagihan
            </h2>
            {billsQuery.isLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : bills.length === 0 ? (
              <EmptyState
                icon={<Receipt className="h-6 w-6" aria-hidden="true" />}
                title="Belum ada tagihan"
              />
            ) : (
              <div className="space-y-2.5">
                {bills.map((bill) => (
                  <Card key={bill.id}>
                    <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4">
                      <div>
                        <p className="font-semibold text-text">
                          {bill.description || bill.bill_type.toUpperCase()}
                        </p>
                        <p className="text-sm text-text-muted">
                          Jatuh tempo {formatDate(bill.due_date)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="num text-base font-bold text-text">
                          <Money amount={bill.amount} />
                        </span>
                        <StatusBadge domain="bill" value={bill.status} />
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
