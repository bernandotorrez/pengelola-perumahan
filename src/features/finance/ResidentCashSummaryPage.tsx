import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { FileText, Table2, TrendingUp, Wallet } from 'lucide-react';
import { useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate, formatRupiah } from '@/lib/format';
import { getResidentCashSummary } from './api';

function currentMonthRange() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const lastDay = new Date(y, now.getMonth() + 1, 0).getDate();
  return {
    from: `${y}-${m}-01`,
    to: `${y}-${m}-${String(lastDay).padStart(2, '0')}`,
  };
}

export function ResidentCashSummaryPage() {
  const initial = currentMonthRange();
  const [fromDate, setFromDate] = useState(initial.from);
  const [toDate, setToDate] = useState(initial.to);
  const [showTable, setShowTable] = useState(false);

  const summaryQuery = useQuery({
    queryKey: ['finance', 'cash-summary', fromDate, toDate],
    queryFn: () => getResidentCashSummary(fromDate, toDate),
  });

  const data = summaryQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transparansi Kas Warga"
        subtitle="Ringkasan saldo kas, arus pemasukan-pengeluaran bulanan, dan daftar pengeluaran operasional."
        actions={
          <Button asChild variant="outline" size="sm">
            <Link to="/dokumen">
              <FileText className="h-4 w-4" aria-hidden="true" />
              <span>Laporan Resmi Bulanan</span>
            </Link>
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label="Dari tanggal">
          <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        </FormField>
        <FormField label="Sampai tanggal">
          <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </FormField>
      </div>

      {summaryQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : !data ? (
        <EmptyState title="Ringkasan kas belum tersedia" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.balances.map((b) => (
              <Card key={b.cash_account_id}>
                <CardHeader className="pb-1">
                  <div className="flex items-center gap-2 text-sm text-text-muted">
                    <Wallet className="h-4 w-4 text-action" aria-hidden="true" />
                    <span>{b.name}</span>
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="num text-2xl font-bold text-text">
                    <Money amount={b.balance} />
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-action" aria-hidden="true" />
                <CardTitle className="text-base">Tren Pemasukan & Pengeluaran 12 Bulan</CardTitle>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowTable((v) => !v)}
              >
                <Table2 className="h-4 w-4" aria-hidden="true" />
                <span>{showTable ? 'Lihat sebagai grafik' : 'Lihat sebagai tabel'}</span>
              </Button>
            </CardHeader>
            <CardContent>
              {showTable ? (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-divider text-text-muted">
                        <th className="py-2 pr-3">Bulan</th>
                        <th className="py-2 pr-3">Pemasukan</th>
                        <th className="py-2">Pengeluaran</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.monthly_trend.map((row) => (
                        <tr key={row.period} className="border-b border-divider last:border-b-0">
                          <td className="py-2 pr-3">{row.period.slice(0, 7)}</td>
                          <td className="num py-2 pr-3 text-success-text">
                            <Money amount={row.total_in} />
                          </td>
                          <td className="num py-2 text-danger-text">
                            <Money amount={row.total_out} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="h-64 w-full" aria-label="Grafik tren kas 12 bulan">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.monthly_trend.map((r) => ({
                        bulan: r.period.slice(2, 7),
                        Pemasukan: r.total_in,
                        Pengeluaran: r.total_out,
                      }))}
                    >
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="bulan" />
                      <YAxis tickFormatter={(v: number) => `${Math.round(v / 1000)}rb`} />
                      <Tooltip formatter={(val) => formatRupiah(Number(val ?? 0))} />
                      <Legend />
                      <Bar dataKey="Pemasukan" fill="#0B7A64" />
                      <Bar dataKey="Pengeluaran" fill="#B91C1C" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Rincian Pengeluaran Operasional</CardTitle>
            </CardHeader>
            <CardContent>
              {data.expenses.length === 0 ? (
                <p className="text-sm text-text-muted">Belum ada pengeluaran pada rentang tanggal ini.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-divider text-text-muted">
                        <th className="py-2 pr-3">Tanggal</th>
                        <th className="py-2 pr-3">Kategori</th>
                        <th className="py-2 pr-3">Keterangan</th>
                        <th className="py-2">Nominal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.expenses.map((exp) => (
                        <tr key={exp.id} className="border-b border-divider last:border-b-0">
                          <td className="py-2 pr-3 whitespace-nowrap">{formatDate(exp.trx_date)}</td>
                          <td className="py-2 pr-3">{exp.category_name}</td>
                          <td className="py-2 pr-3">{exp.description}</td>
                          <td className="num py-2 font-semibold text-danger-text">
                            <Money amount={exp.amount} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
