import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, CheckCircle2, Clock, Receipt, Wallet } from '@/components/icons';
import { Fragment, useMemo, useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { FilterBar } from '@/components/dashboard/FilterBar';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { getComponentReport, type ComponentReportRow } from './api';

const MAX_MONTHS = 24;

function jakartaMonth(offsetMonths = 0): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const y = Number(parts.find((p) => p.type === 'year')?.value ?? '2026');
  const m = Number(parts.find((p) => p.type === 'month')?.value ?? '1');
  const index = y * 12 + (m - 1) + offsetMonths;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

function monthsBetween(from: string, to: string): number {
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = to.split('-').map(Number);
  return (ty! - fy!) * 12 + (tm! - fm!) + 1;
}

function monthLabel(period: string): string {
  const [y, m] = period.split('-').map(Number);
  return new Intl.DateTimeFormat('id-ID', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y!, m! - 1, 1)));
}

interface Totals {
  billed: number;
  paid: number;
  outstanding: number;
  waived: number;
}

function sum(rows: ComponentReportRow[]): Totals {
  return rows.reduce<Totals>(
    (acc, r) => ({
      billed: acc.billed + r.billed,
      paid: acc.paid + r.paid,
      outstanding: acc.outstanding + r.outstanding,
      waived: acc.waived + r.waived,
    }),
    { billed: 0, paid: 0, outstanding: 0, waived: 0 },
  );
}

function AmountCells({ totals }: { totals: Totals }) {
  return (
    <>
      <td className="num text-right">
        <Money amount={totals.billed} />
      </td>
      <td className="num text-right">
        <Money amount={totals.paid} />
      </td>
      <td className="num text-right">
        <Money amount={totals.outstanding} />
      </td>
      <td className="num text-right">
        <Money amount={totals.waived} />
      </td>
    </>
  );
}

export function ComponentReportPage() {
  const [fromMonth, setFromMonth] = useState(jakartaMonth(-5));
  const [toMonth, setToMonth] = useState(jakartaMonth());

  const monthCount = fromMonth && toMonth ? monthsBetween(fromMonth, toMonth) : 0;
  const rangeError =
    !fromMonth || !toMonth
      ? 'Pilih bulan awal dan bulan akhir.'
      : monthCount < 1
      ? 'Bulan akhir tidak boleh sebelum bulan awal.'
      : monthCount > MAX_MONTHS
        ? `Rentang laporan maksimal ${MAX_MONTHS} bulan.`
        : null;

  const reportQuery = useQuery({
    queryKey: ['billing', 'component-report', fromMonth, toMonth],
    queryFn: () => getComponentReport(`${fromMonth}-01`, `${toMonth}-01`),
    enabled: rangeError === null,
  });

  const rows = useMemo(() => reportQuery.data ?? [], [reportQuery.data]);
  const periods = useMemo(() => [...new Set(rows.map((r) => r.period))].sort(), [rows]);
  const totals = useMemo(() => sum(rows), [rows]);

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
        title="Laporan per Komponen"
        subtitle="Berapa yang ditagih, sudah lunas, dan belum dibayar untuk setiap komponen IPL per bulan."
      />

      <FilterBar label="Pilih rentang bulan">
        <Input
          type="month"
          aria-label="Dari bulan"
          value={fromMonth}
          onChange={(e) => setFromMonth(e.target.value)}
        />
        <Input
          type="month"
          aria-label="Sampai bulan"
          value={toMonth}
          onChange={(e) => setToMonth(e.target.value)}
        />
      </FilterBar>

      {rangeError ? (
        <p className="text-sm font-medium text-danger-text" role="alert">
          {rangeError}
        </p>
      ) : null}

      {reportQuery.isSuccess ? (
        <StatGrid>
          <StatCard label="Total ditagih" value={<Money amount={totals.billed} />} icon={Receipt} />
          <StatCard
            label="Sudah lunas"
            value={<Money amount={totals.paid} />}
            icon={CheckCircle2}
            tone="success"
          />
          <StatCard
            label="Belum dibayar"
            value={<Money amount={totals.outstanding} />}
            icon={Wallet}
            tone="danger"
          />
          <StatCard
            label="Dibebaskan"
            value={<Money amount={totals.waived} />}
            icon={Clock}
            tone="warning"
          />
        </StatGrid>
      ) : null}

      {reportQuery.isError ? (
        <p className="text-sm font-medium text-danger-text" role="alert">
          Laporan tidak dapat dimuat.
        </p>
      ) : null}

      {reportQuery.isError ? null : (
        <DataPanel title="Rincian per Bulan dan Komponen" flush>
          {reportQuery.isLoading ? (
            <div className="p-4">
              <Skeleton className="h-40 w-full" />
            </div>
          ) : rows.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<Receipt className="size-6" aria-hidden="true" />}
                title="Belum ada tagihan pada rentang ini"
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="sp-table">
                <thead>
                  <tr>
                    <th className="font-medium">Bulan</th>
                    <th className="font-medium">Komponen</th>
                    <th className="text-right font-medium">Ditagih</th>
                    <th className="text-right font-medium">Lunas</th>
                    <th className="text-right font-medium">Belum bayar</th>
                    <th className="text-right font-medium">Dibebaskan</th>
                  </tr>
                </thead>
                <tbody>
                  {periods.map((period) => {
                    const periodRows = rows.filter((r) => r.period === period);
                    return (
                      <Fragment key={period}>
                        {periodRows.map((r, index) => (
                          <tr
                            key={`${period}-${r.component_id ?? 'none'}`}
                            className="border-b border-divider"
                          >
                            <td>{index === 0 ? monthLabel(period) : ''}</td>
                            <td>{r.component_name ?? 'Tanpa rincian (tagihan lama)'}</td>
                            <AmountCells totals={r} />
                          </tr>
                        ))}
                        <tr className="border-b border-divider bg-surface-subtle font-semibold">
                          <td colSpan={2}>Subtotal {monthLabel(period)}</td>
                          <AmountCells totals={sum(periodRows)} />
                        </tr>
                      </Fragment>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="font-bold">
                    <td colSpan={2}>Total</td>
                    <AmountCells totals={totals} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </DataPanel>
      )}
    </div>
  );
}
