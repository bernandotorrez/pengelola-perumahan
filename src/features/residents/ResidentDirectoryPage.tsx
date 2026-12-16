import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from '@tanstack/react-table';
import { Clock, FileSpreadsheet, Home, UserCheck, Users } from '@/components/icons';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { PaginationBar } from '@/components/common/PaginationBar';
import { StatusBadge } from '@/components/common/StatusBadge';
import { usePageState } from '@/components/common/usePageState';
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
import { listRts } from '@/features/structure/api';
import { toAppError } from '@/lib/errors';
import { hasAnyRole } from '@/lib/permissions';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import {
  getResidentDirectorySummary,
  listAllResidentDirectory,
  listResidentDirectoryPage,
  type DirectoryResidentRow,
} from './directoryApi';
import { downloadResidentsExcel, type ResidentExportInput } from './exportResidentsExcel';

const columnHelper = createColumnHelper<DirectoryResidentRow>();

export function ResidentDirectoryPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const canExport = hasAnyRole(claims, ['super_admin', 'ketua_rw', 'sekretaris', 'ketua_rt']);

  const [search, setSearch] = useState('');
  const [rtFilter, setRtFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [exporting, setExporting] = useState(false);

  const debouncedSearch = useDebouncedValue(search);
  const filters = useMemo(
    () => ({
      rtId: rtFilter === 'all' ? undefined : rtFilter,
      status: statusFilter === 'all' ? undefined : statusFilter,
      search: debouncedSearch,
    }),
    [rtFilter, statusFilter, debouncedSearch],
  );
  const paging = usePageState(`${rtFilter}|${statusFilter}|${debouncedSearch}`);

  const query = useQuery({
    queryKey: ['residents', 'directory', 'page', filters, paging.page, paging.pageSize],
    queryFn: () => listResidentDirectoryPage(filters, paging.page, paging.pageSize),
    placeholderData: keepPreviousData,
  });
  const summaryQuery = useQuery({
    queryKey: ['residents', 'directory', 'summary'],
    queryFn: getResidentDirectorySummary,
  });
  const rtsQuery = useQuery({ queryKey: ['structure', 'rts'], queryFn: listRts });

  const rows = useMemo(() => query.data?.rows ?? [], [query.data]);
  const total = query.data?.total ?? 0;
  const { clampTo } = paging;
  useEffect(() => {
    if (query.data) clampTo(query.data.total);
  }, [query.data, clampTo]);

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
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });
  const tableRows = table.getRowModel().rows;
  const stats = summaryQuery.data ?? { residents: 0, households: 0, verified: 0, pending: 0 };

  async function handleExportExcel() {
    setExporting(true);
    try {
      const all = await listAllResidentDirectory(filters);
      const exportInput: ResidentExportInput[] = all.rows.map((r) => ({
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
      if (all.truncated) {
        toast.warning('Hasil terpotong di 10.000 baris. Persempit penyaring lalu ekspor lagi.');
      }
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setExporting(false);
    }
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
              loading={exporting}
              disabled={total === 0}
              onClick={() => void handleExportExcel()}
            >
              <FileSpreadsheet className="size-4" aria-hidden="true" />
              <span>Ekspor Excel ({total})</span>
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
            {(rtsQuery.data ?? []).map((rt) => (
              <SelectItem key={rt.id} value={rt.id}>
                RT {String(rt.number).padStart(2, '0')}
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
        count={total}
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
          <>
            <div {...scrollRegionProps('Tabel data warga')}>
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
                  {tableRows.map((row) => (
                    <tr key={row.id} role="row">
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
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={paging.page}
              pageSize={paging.pageSize}
              total={total}
              onPageChange={paging.setPage}
              onPageSizeChange={paging.setPageSize}
              loading={query.isPlaceholderData}
            />
          </>
        )}
      </DataPanel>
    </div>
  );
}
