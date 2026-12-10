import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { FileCheck2, Receipt, Settings2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/lib/format';
import { listAdminBills, type BillStatus } from './api';

export function AdminBillsPage() {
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

  const filtered = useMemo(() => {
    const q = unitSearch.trim().toLowerCase();
    return (billsQuery.data ?? []).filter(
      (b) => !q || b.unit_label.toLowerCase().includes(q),
    );
  }, [billsQuery.data, unitSearch]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daftar Tagihan IPL"
        subtitle="Pantau status tagihan seluruh rumah yang ditagih."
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
                    <th className="py-2 font-medium">Status</th>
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
                      <td className="py-2.5">
                        <StatusBadge domain="bill" value={b.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
