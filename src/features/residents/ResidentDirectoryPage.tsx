import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { FileSpreadsheet, Users } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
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
import { hasAnyRole } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import { downloadResidentsExcel, type ResidentExportInput } from './exportResidentsExcel';

export interface DirectoryResidentRow {
  resident_id: string;
  household_id: string;
  rt_id: string;
  rt_number: number;
  unit_label: string;
  occupancy: string;
  household_status: string;
  full_name: string;
  relationship: string;
  gender: string | null;
  residency_status: string;
  phone: string | null;
  occupation: string | null;
}

async function listResidentDirectory(): Promise<DirectoryResidentRow[]> {
  const { data, error } = await supabase
    .from('residents')
    .select(
      'id, household_id, rt_id, full_name, relationship, gender, residency_status, phone, occupation, households(status, occupancy, units(label), rts(number))',
    )
    .eq('is_active', true)
    .order('full_name', { ascending: true });

  if (error) throw error;

  return (data ?? []).map((r) => {
    const hh = r.households as {
      status?: string;
      occupancy?: string;
      units?: { label?: string } | null;
      rts?: { number?: number } | null;
    } | null;
    return {
      resident_id: r.id,
      household_id: r.household_id,
      rt_id: r.rt_id,
      rt_number: hh?.rts?.number ?? 0,
      unit_label: hh?.units?.label ?? '-',
      occupancy: hh?.occupancy ?? 'other',
      household_status: hh?.status ?? 'pending_verification',
      full_name: r.full_name,
      relationship: r.relationship,
      gender: r.gender,
      residency_status: r.residency_status,
      phone: r.phone,
      occupation: r.occupation,
    };
  });
}

const columnHelper = createColumnHelper<DirectoryResidentRow>();

export function ResidentDirectoryPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const canExport = hasAnyRole(claims, ['super_admin', 'ketua_rw', 'sekretaris', 'ketua_rt']);

  const [search, setSearch] = useState('');
  const [rtFilter, setRtFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const query = useQuery({
    queryKey: ['residents', 'directory'],
    queryFn: listResidentDirectory,
  });

  const rows = useMemo(() => query.data ?? [], [query.data]);

  const rtNumbers = useMemo(
    () => Array.from(new Set(rows.map((r) => r.rt_number).filter((n) => n > 0))).sort((a, b) => a - b),
    [rows],
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (rtFilter !== 'all' && String(r.rt_number) !== rtFilter) return false;
      if (statusFilter !== 'all' && r.household_status !== statusFilter) return false;
      if (
        q &&
        !r.full_name.toLowerCase().includes(q) &&
        !r.unit_label.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [rows, rtFilter, statusFilter, search]);

  const columns = useMemo(
    () => [
      columnHelper.accessor('unit_label', {
        header: 'Unit',
        cell: (info) => <span className="num font-semibold text-text">{info.getValue()}</span>,
      }),
      columnHelper.accessor('full_name', {
        header: 'Nama',
        cell: (info) => (
          <Link
            to="/admin/warga/$householdId"
            params={{ householdId: info.row.original.household_id }}
            className="font-medium text-action underline"
          >
            {info.getValue()}
          </Link>
        ),
      }),
      columnHelper.accessor('relationship', {
        header: 'Hubungan',
        cell: (info) => t(`enums.relationship.${info.getValue()}`),
      }),
      columnHelper.accessor('rt_number', {
        header: 'RT',
        cell: (info) => `RT ${String(info.getValue()).padStart(2, '0')}`,
      }),
      columnHelper.accessor('household_status', {
        header: 'Status KK',
        cell: (info) => <StatusBadge domain="household" value={info.getValue()} />,
      }),
    ],
    [t],
  );

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: filteredRows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const tableRows = table.getRowModel().rows;
  const virtualizer = useVirtualizer({
    count: tableRows.length,
    getScrollElement: () => scrollContainerRef.current,
    estimateSize: () => 56,
    overscan: 10,
  });

  function handleExportExcel() {
    const exportInput: ResidentExportInput[] = filteredRows.map((r) => ({
      unit_label: r.unit_label,
      rt_number: r.rt_number,
      occupancy: t(`enums.household_occupancy.${r.occupancy}`),
      household_status: t(`status.household.${r.household_status}`, r.household_status),
      full_name: r.full_name,
      relationship: t(`enums.relationship.${r.relationship}`),
      gender: r.gender ? t(`enums.gender.${r.gender}`) : null,
      residency_status: t(`enums.residency_status.${r.residency_status}`),
      phone: r.phone,
      occupation: r.occupation,
    }));
    downloadResidentsExcel(exportInput);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Daftar Warga"
        subtitle="Direktori penghuni terdaftar sesuai cakupan hak akses peran Anda."
        actions={
          canExport ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={filteredRows.length === 0}
              onClick={handleExportExcel}
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              <span>Ekspor Excel ({filteredRows.length})</span>
            </Button>
          ) : null
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <Input
          aria-label="Cari nama warga atau nomor rumah"
          placeholder="Cari nama atau unit (mis. C-12)"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select value={rtFilter} onValueChange={setRtFilter}>
          <SelectTrigger aria-label="Filter RT">
            <SelectValue placeholder="Semua RT" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua RT</SelectItem>
            {rtNumbers.map((n) => (
              <SelectItem key={n} value={String(n)}>
                RT {String(n).padStart(2, '0')}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger aria-label="Filter status KK">
            <SelectValue placeholder="Semua status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua status</SelectItem>
            <SelectItem value="verified">Terverifikasi</SelectItem>
            <SelectItem value="pending_verification">Menunggu verifikasi</SelectItem>
            <SelectItem value="rejected">Perlu perbaikan</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {query.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : tableRows.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada data warga yang cocok"
        />
      ) : (
        <div
          ref={scrollContainerRef}
          className="max-h-[540px] overflow-auto rounded-[14px] border border-divider bg-surface"
        >
          <table className="w-full text-left text-sm">
            <thead className="sticky top-0 z-10 border-b border-divider bg-surface-subtle text-text-muted">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((header) => (
                    <th key={header.id} className="px-4 py-3 font-semibold">
                      {flexRender(header.column.columnDef.header, header.getContext())}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody
              style={{ height: `${virtualizer.getTotalSize()}px`, position: 'relative' }}
              className="divide-y divide-divider"
            >
              {virtualizer.getVirtualItems().map((vRow) => {
                const row = tableRows[vRow.index];
                if (!row) return null;
                return (
                  <tr key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-4 py-3 text-text">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
