import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Clock, FileSpreadsheet, Home, UserCheck, Users } from '@/components/icons';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { FilterBar } from '@/components/dashboard/FilterBar';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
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
      'id, household_id, rt_id, full_name, relationship, gender, residency_status, phone, occupation, households!residents_household_id_fkey(status, occupancy, units(label), rts(number))',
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
    () =>
      Array.from(new Set(rows.map((r) => r.rt_number).filter((n) => n > 0))).sort((a, b) => a - b),
    [rows],
  );

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (rtFilter !== 'all' && String(r.rt_number) !== rtFilter) return false;
      if (statusFilter !== 'all' && r.household_status !== statusFilter) return false;
      if (q && !r.full_name.toLowerCase().includes(q) && !r.unit_label.toLowerCase().includes(q)) {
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
            className="font-semibold text-action underline-offset-2 hover:underline"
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
    estimateSize: () => 60,
    overscan: 10,
    // The scroll box starts empty (its header is hidden on phones), so seed a height to render the first rows.
    initialRect: { width: 0, height: 620 },
  });
  const virtualItems = virtualizer.getVirtualItems();
  const paddingTop = virtualItems.length > 0 ? (virtualItems[0]?.start ?? 0) : 0;
  const paddingBottom =
    virtualItems.length > 0
      ? virtualizer.getTotalSize() - (virtualItems[virtualItems.length - 1]?.end ?? 0)
      : 0;

  const stats = useMemo(() => {
    const households = new Map<string, string>();
    for (const r of rows) households.set(r.household_id, r.household_status);
    const statuses = Array.from(households.values());
    return {
      residents: rows.length,
      households: households.size,
      verified: statuses.filter((v) => v === 'verified').length,
      pending: statuses.filter((v) => v === 'pending_verification').length,
    };
  }, [rows]);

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
    <div className="space-y-5">
      <PageHeader
        title="Daftar Warga"
        subtitle="Direktori penghuni terdaftar sesuai cakupan hak akses peran Anda."
      />

      <StatGrid>
        <StatCard label="Jiwa tercatat" value={stats.residents} icon={Users} />
        <StatCard label="Kepala keluarga (KK)" value={stats.households} icon={Home} tone="info" />
        <StatCard label="KK terverifikasi" value={stats.verified} icon={UserCheck} tone="success" />
        <StatCard
          label="Menunggu verifikasi"
          value={stats.pending}
          icon={Clock}
          tone="warning"
          hint="Diperiksa oleh Ketua RT"
        />
      </StatGrid>

      <FilterBar
        label="Cari dan saring warga"
        actions={
          canExport ? (
            <Button
              type="button"
              variant="outline"
              disabled={filteredRows.length === 0}
              onClick={handleExportExcel}
            >
              <FileSpreadsheet className="size-4" aria-hidden="true" />
              <span>Ekspor Excel ({filteredRows.length})</span>
            </Button>
          ) : null
        }
      >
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
      </FilterBar>

      <DataPanel
        title="Data warga"
        count={`${filteredRows.length} dari ${rows.length}`}
        description="Klik nama untuk membuka detail keluarga."
        flush
      >
        {query.isLoading ? (
          <div className="p-4">
            <Skeleton className="h-64 w-full" />
          </div>
        ) : tableRows.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<Users className="size-6" aria-hidden="true" />}
              title="Belum ada data warga yang cocok"
            />
          </div>
        ) : (
          <div
            ref={scrollContainerRef}
            {...scrollRegionProps('Tabel data warga', 'max-h-[620px] overflow-auto')}
          >
            <table className="sp-table sp-table--stack" role="table">
              <thead>
                {table.getHeaderGroups().map((hg) => (
                  <tr key={hg.id} role="row">
                    {hg.headers.map((header) => (
                      <th key={header.id} role="columnheader" scope="col">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {paddingTop > 0 ? (
                  <tr aria-hidden="true" style={{ height: paddingTop, padding: 0, border: 0 }}>
                    <td colSpan={columns.length} data-label="" style={{ padding: 0, border: 0 }} />
                  </tr>
                ) : null}
                {virtualItems.map((vRow) => {
                  const row = tableRows[vRow.index];
                  if (!row) return null;
                  return (
                    <tr
                      key={row.id}
                      role="row"
                      data-index={vRow.index}
                      ref={virtualizer.measureElement}
                    >
                      {row.getVisibleCells().map((cell) => (
                        <td
                          key={cell.id}
                          data-label={String(cell.column.columnDef.header ?? '')}
                          className="text-text"
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                {paddingBottom > 0 ? (
                  <tr aria-hidden="true" style={{ height: paddingBottom, padding: 0, border: 0 }}>
                    <td colSpan={columns.length} data-label="" style={{ padding: 0, border: 0 }} />
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        )}
      </DataPanel>
    </div>
  );
}
