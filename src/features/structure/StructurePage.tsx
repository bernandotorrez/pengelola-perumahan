import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Check,
  CircleCheck,
  Copy,
  FileDown,
  Home,
  KeyRound,
  MapPin,
  Plus,
  Upload,
} from '@/components/icons';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { PaginationBar } from '@/components/common/PaginationBar';
import { usePageState } from '@/components/common/usePageState';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { FilterBar } from '@/components/dashboard/FilterBar';
import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/features/auth/useAuth';
import type { Database } from '@/lib/database.types';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { toAppError } from '@/lib/errors';
import {
  createBlock,
  createRt,
  renameRt,
  setRtActive,
  createUnit,
  generateUnitInviteCode,
  getEstatePlan,
  getUnitCounts,
  listBlocks,
  listRts,
  listUnitsPage,
  moveBlockToRt,
  updateUnit,
  type UnitRow,
} from './api';
import type { BlockRow, RtRow } from './api';
import { UnitCsvImportDialog } from './UnitCsvImportDialog';

export function StructurePage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  const estateId = claims?.estate_id ?? '';
  const canEdit = claims?.roles.includes('super_admin') ?? false;
  const isKetuaRt = claims?.roles.includes('ketua_rt') ?? false;
  const rtScopes = new Set(claims?.rt_scopes ?? []);

  const [tab, setTab] = useState<'units' | 'blocks' | 'rts'>('units');
  const [search, setSearch] = useState('');
  const [rtFilter, setRtFilter] = useState<string>('all');
  const [csvOpen, setCsvOpen] = useState(false);

  const [inviteResult, setInviteResult] = useState<{
    unitLabel: string;
    rtNumber: number;
    code: string;
  } | null>(null);
  const [inviteCopied, setInviteCopied] = useState(false);
  const [inviteBusyUnitId, setInviteBusyUnitId] = useState<string | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  const [renameTarget, setRenameTarget] = useState<RtRow | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [toggleTarget, setToggleTarget] = useState<RtRow | null>(null);
  const [rtBusy, setRtBusy] = useState(false);
  const [rtDialog, setRtDialog] = useState(false);
  const [rtNum, setRtNum] = useState('');
  const [rtName, setRtName] = useState('');

  const [blockDialog, setBlockDialog] = useState(false);
  const [blockRtId, setBlockRtId] = useState('');
  const [blockCode, setBlockCode] = useState('');
  const [blockName, setBlockName] = useState('');

  const [moveTarget, setMoveTarget] = useState<BlockRow | null>(null);
  const [moveRtId, setMoveRtId] = useState('');
  const [moving, setMoving] = useState(false);

  const [unitDialog, setUnitDialog] = useState(false);
  const [unitBlockId, setUnitBlockId] = useState('');
  const [unitNumber, setUnitNumber] = useState('');
  const [unitNumberError, setUnitNumberError] = useState(false);
  const unitNumberInput = useRef<HTMLInputElement>(null);
  const [unitOcc, setUnitOcc] =
    useState<Database['public']['Enums']['occupancy_status']>('owner_occupied');

  const rtsQuery = useQuery({ queryKey: ['structure', 'rts'], queryFn: listRts });
  const blocksQuery = useQuery({ queryKey: ['structure', 'blocks'], queryFn: listBlocks });
  const debouncedSearch = useDebouncedValue(search);
  const paging = usePageState(`${rtFilter}|${debouncedSearch}`);
  const unitsQuery = useQuery({
    queryKey: [
      'structure',
      'units',
      'page',
      { rtId: rtFilter, search: debouncedSearch, page: paging.page, pageSize: paging.pageSize },
    ],
    queryFn: () =>
      listUnitsPage({
        rtId: rtFilter === 'all' ? undefined : rtFilter,
        search: debouncedSearch,
        page: paging.page,
        pageSize: paging.pageSize,
      }),
    placeholderData: keepPreviousData,
  });
  const countsQuery = useQuery({
    queryKey: ['structure', 'units', 'counts'],
    queryFn: getUnitCounts,
  });
  const planQuery = useQuery({ queryKey: ['structure', 'plan'], queryFn: getEstatePlan });
  const { clampTo } = paging;
  const unitsTotal = unitsQuery.data?.total;
  useEffect(() => {
    if (unitsTotal !== undefined) clampTo(unitsTotal);
  }, [unitsTotal, clampTo]);

  function invalidateAll() {
    void queryClient.invalidateQueries({ queryKey: ['structure'] });
  }

  const rts = rtsQuery.data ?? [];
  const activeRtIds = new Set(rts.filter((r) => r.is_active).map((r) => r.id));
  const blocks = blocksQuery.data ?? [];
  const units = unitsQuery.data?.rows ?? [];
  const unitCounts = countsQuery.data;
  const plan = planQuery.data;
  const planFull =
    plan?.maxHomes != null && (unitCounts?.total ?? plan.unitsCount) >= plan.maxHomes;

  const rtById = new Map(rts.map((r) => [r.id, r]));
  const blockById = new Map(blocks.map((b) => [b.id, b]));

  async function handleRenameRt(e: React.FormEvent) {
    e.preventDefault();
    if (!renameTarget) return;
    setRtBusy(true);
    try {
      await renameRt(renameTarget.id, renameValue.trim() || null);
      toast.success('Nama RT disimpan.');
      setRenameTarget(null);
      invalidateAll();
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setRtBusy(false);
    }
  }

  async function handleToggleRt() {
    if (!toggleTarget) return;
    const activate = !toggleTarget.is_active;
    setRtBusy(true);
    try {
      await setRtActive(toggleTarget.id, activate);
      toast.success(activate ? 'RT diaktifkan kembali.' : 'RT dinonaktifkan.');
      setToggleTarget(null);
      invalidateAll();
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
      setToggleTarget(null);
    } finally {
      setRtBusy(false);
    }
  }

  async function handleAddRt(e: React.FormEvent) {
    e.preventDefault();
    try {
      await createRt(estateId, Number.parseInt(rtNum, 10), rtName.trim() || null);
      toast.success('RT berhasil ditambahkan.');
      setRtNum('');
      setRtName('');
      setRtDialog(false);
      invalidateAll();
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    }
  }

  async function handleAddBlock(e: React.FormEvent) {
    e.preventDefault();
    try {
      await createBlock(estateId, blockRtId, blockCode, blockName.trim() || null);
      toast.success('Blok berhasil ditambahkan.');
      setBlockCode('');
      setBlockName('');
      setBlockDialog(false);
      invalidateAll();
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    }
  }

  async function handleMoveBlock(e: React.FormEvent) {
    e.preventDefault();
    if (!moveTarget || !moveRtId) return;
    setMoving(true);
    try {
      const unitCount = await moveBlockToRt(moveTarget.id, moveRtId);
      const to = rtById.get(moveRtId);
      toast.success(
        `${moveTarget.name ?? `Blok ${moveTarget.code}`} dipindah ke ${
          to ? (to.name ?? `RT ${String(to.number).padStart(2, '0')}`) : 'RT baru'
        } (${unitCount} rumah ikut pindah).`,
      );
      setMoveTarget(null);
      setMoveRtId('');
      invalidateAll();
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setMoving(false);
    }
  }

  async function handleAddUnit(e: React.FormEvent) {
    e.preventDefault();
    const blk = blockById.get(unitBlockId);
    if (!blk) return;
    try {
      await createUnit({
        estateId,
        blockId: blk.id,
        rtId: blk.rt_id,
        blockCode: blk.code,
        number: unitNumber,
        occupancyStatus: unitOcc,
        billingParty: unitOcc === 'rented' ? 'tenant' : 'owner',
        isBillable: unitOcc !== 'not_handed_over',
      });
      toast.success(t('structure.unit_added'));
      setUnitNumber('');
      setUnitDialog(false);
      invalidateAll();
    } catch (err: unknown) {
      const error = toAppError(err);
      if (error.code === 'INVALID_UNIT_NUMBER') {
        setUnitNumberError(true);
        unitNumberInput.current?.focus();
      } else {
        toast.error(t(error.messageKey, t('errors.unknown')));
      }
    }
  }

  async function handleToggleBillable(unitId: string, current: boolean) {
    try {
      await updateUnit(unitId, { is_billable: !current });
      toast.success('Status tagihan unit diperbarui.');
      invalidateAll();
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    }
  }

  function canGenerateInviteFor(unit: UnitRow): boolean {
    if (canEdit) return true;
    return isKetuaRt && rtScopes.has(unit.rt_id);
  }

  async function handleGenerateInvite(unit: UnitRow) {
    setInviteBusyUnitId(unit.id);
    try {
      const code = await generateUnitInviteCode(unit.id);
      const rt = rtById.get(unit.rt_id);
      setInviteResult({
        unitLabel: unit.label,
        rtNumber: rt?.number ?? 1,
        code,
      });
      setInviteCopied(false);
      invalidateAll();
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setInviteBusyUnitId(null);
    }
  }

  async function handleDownloadInvitePdf() {
    if (!inviteResult) return;
    setPdfBusy(true);
    try {
      const { generateInvitePdfBlob } = await import('./InviteSheetPdf');
      const blob = await generateInvitePdfBlob([inviteResult], window.location.origin);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `undangan-${inviteResult.unitLabel}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setPdfBusy(false);
    }
  }

  const isLoading = rtsQuery.isLoading || blocksQuery.isLoading || unitsQuery.isLoading;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Struktur & Rumah"
        subtitle="Kelola data RT, Blok, dan daftar rumah Perumahan KIR 2."
        actions={
          canEdit ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setCsvOpen(true)}>
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Impor CSV</span>
              </Button>
              <Button type="button" size="sm" onClick={() => setUnitDialog(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Tambah Rumah</span>
              </Button>
            </div>
          ) : null
        }
      />

      {planFull && plan ? (
        <Alert variant="warning" title={t('plan.full_title', { max: plan.maxHomes })}>
          {plan.nextTier
            ? t('plan.full_body', { next: plan.nextTier })
            : t('plan.full_body_custom')}
        </Alert>
      ) : null}

      {!isLoading && unitCounts && unitCounts.total > 0 ? (
        <StatGrid>
          <StatCard
            label="Total rumah"
            value={
              plan?.maxHomes != null ? `${unitCounts.total} / ${plan.maxHomes}` : unitCounts.total
            }
            hint={plan?.maxHomes != null ? t('plan.quota_hint') : undefined}
            icon={Home}
            tone={planFull ? 'warning' : 'neutral'}
          />
          <StatCard
            label="Rumah ditagih IPL"
            value={unitCounts.billable}
            icon={CircleCheck}
            tone="success"
          />
          <StatCard label="Blok" value={blocks.length} icon={Building2} tone="info" />
          <StatCard label="RT aktif" value={activeRtIds.size} icon={MapPin} tone="warning" />
        </StatGrid>
      ) : null}

      <Tabs value={tab} onValueChange={(v) => setTab(v as 'units' | 'blocks' | 'rts')}>
        <TabsList>
          <TabsTrigger value="units">Rumah ({unitCounts?.total ?? 0})</TabsTrigger>
          <TabsTrigger value="blocks">Blok ({blocks.length})</TabsTrigger>
          <TabsTrigger value="rts">RT ({rts.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="units" className="space-y-4">
          <FilterBar label="Cari dan saring rumah">
            <Input
              aria-label="Cari nomor rumah"
              placeholder="Cari blok atau nomor (mis. C-12)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Select value={rtFilter} onValueChange={setRtFilter}>
              <SelectTrigger aria-label="Filter RT">
                <SelectValue placeholder="Semua RT" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua RT</SelectItem>
                {rts.map((rt) => (
                  <SelectItem key={rt.id} value={rt.id}>
                    {rt.name ?? `RT ${String(rt.number).padStart(2, '0')}`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterBar>

          {isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : units.length === 0 ? (
            <EmptyState
              icon={<Building2 className="h-6 w-6" aria-hidden="true" />}
              title="Belum ada rumah yang sesuai"
            />
          ) : (
            <DataPanel title="Daftar rumah" count={unitsQuery.data?.total ?? 0} flush>
              <div {...scrollRegionProps('Tabel rumah')}>
                <table className="sp-table sp-table--stack">
                  <thead>
                    <tr>
                      <th scope="col">Unit</th>
                      <th scope="col">RT</th>
                      <th scope="col">Status Hunian</th>
                      <th scope="col">Penanggung</th>
                      <th scope="col">Ditagih IPL</th>
                      <th scope="col">Undangan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {units.map((unit) => {
                      const rt = rtById.get(unit.rt_id);
                      return (
                        <tr key={unit.id}>
                          <td data-label="Unit" className="num font-semibold text-text">
                            {unit.label}
                          </td>
                          <td data-label="RT" className="text-text-muted">
                            {rt ? `RT ${String(rt.number).padStart(2, '0')}` : '-'}
                          </td>
                          <td data-label="Status Hunian" className="text-text">
                            {t(`enums.occupancy_status.${unit.occupancy_status}`)}
                          </td>
                          <td data-label="Penanggung" className="text-text-muted">
                            {unit.billing_party === 'tenant' ? 'Penyewa' : 'Pemilik'}
                          </td>
                          <td data-label="Ditagih IPL">
                            {canEdit ? (
                              <Button
                                type="button"
                                size="sm"
                                variant={unit.is_billable ? 'secondary' : 'outline'}
                                onClick={() => handleToggleBillable(unit.id, unit.is_billable)}
                              >
                                {unit.is_billable ? 'Aktif' : 'Nonaktif'}
                              </Button>
                            ) : unit.is_billable ? (
                              'Aktif'
                            ) : (
                              'Nonaktif'
                            )}
                          </td>
                          <td data-label="Undangan">
                            {canGenerateInviteFor(unit) ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                loading={inviteBusyUnitId === unit.id}
                                onClick={() => handleGenerateInvite(unit)}
                              >
                                <KeyRound className="h-4 w-4" aria-hidden="true" />
                                <span>Buat Kode</span>
                              </Button>
                            ) : (
                              <span className="text-xs text-text-subtle">-</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                page={paging.page}
                pageSize={paging.pageSize}
                total={unitsQuery.data?.total ?? 0}
                onPageChange={paging.setPage}
                onPageSizeChange={paging.setPageSize}
                loading={unitsQuery.isPlaceholderData}
              />
            </DataPanel>
          )}
        </TabsContent>

        <TabsContent value="blocks" className="space-y-4">
          <DataPanel
            title="Daftar blok"
            count={blocks.length}
            flush
            actions={
              canEdit ? (
                <Button type="button" size="sm" onClick={() => setBlockDialog(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Tambah Blok</span>
                </Button>
              ) : undefined
            }
          >
            <div {...scrollRegionProps('Tabel blok')}>
              <table className="sp-table sp-table--stack">
                <thead>
                  <tr>
                    <th scope="col">Blok</th>
                    <th scope="col">Kode</th>
                    <th scope="col">RT</th>
                    {canEdit ? <th scope="col">Aksi</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {blocks.map((blk) => {
                    const rt = rtById.get(blk.rt_id);
                    return (
                      <tr key={blk.id}>
                        <td data-label="Blok" className="font-semibold text-text">
                          {blk.name ?? `Blok ${blk.code}`}
                        </td>
                        <td data-label="Kode" className="num">
                          {blk.code}
                        </td>
                        <td data-label="RT" className="text-text-muted">
                          {rt ? `RT ${String(rt.number).padStart(2, '0')}` : '-'}
                        </td>
                        {canEdit ? (
                          <td data-label="Aksi">
                            <div className="flex flex-wrap justify-end gap-1.5 md:justify-start">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                aria-label={`Ubah RT ${blk.name ?? `Blok ${blk.code}`}`}
                                onClick={() => {
                                  setMoveTarget(blk);
                                  setMoveRtId('');
                                }}
                              >
                                Ubah RT
                              </Button>
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </DataPanel>
        </TabsContent>

        <TabsContent value="rts" className="space-y-4">
          <DataPanel
            title="Daftar RT"
            count={rts.length}
            flush
            actions={
              canEdit ? (
                <Button type="button" size="sm" onClick={() => setRtDialog(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>Tambah RT</span>
                </Button>
              ) : undefined
            }
          >
            <div {...scrollRegionProps('Tabel RT')}>
              <table className="sp-table sp-table--stack">
                <thead>
                  <tr>
                    <th scope="col">RT</th>
                    <th scope="col">Nomor RT</th>
                    <th scope="col">Jumlah blok</th>
                    <th scope="col">Status</th>
                    {canEdit ? <th scope="col">Aksi</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {rts.map((rt) => (
                    <tr key={rt.id}>
                      <td data-label="RT" className="font-semibold text-text">
                        {rt.name ?? `RT ${String(rt.number).padStart(2, '0')}`}
                      </td>
                      <td data-label="Nomor RT" className="num">
                        {String(rt.number).padStart(2, '0')}
                      </td>
                      <td data-label="Jumlah blok" className="num">
                        {blocks.filter((blk) => blk.rt_id === rt.id).length}
                      </td>
                      <td data-label="Status">
                        <span
                          className={
                            rt.is_active
                              ? 'inline-flex rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success-text'
                              : 'inline-flex rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-semibold text-text-muted'
                          }
                        >
                          {rt.is_active ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </td>
                      {canEdit ? (
                        <td data-label="Aksi">
                          <div className="flex flex-wrap justify-end gap-1.5 md:justify-start">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              aria-label={`Ubah nama ${rt.name ?? `RT ${String(rt.number).padStart(2, '0')}`}`}
                              onClick={() => {
                                setRenameTarget(rt);
                                setRenameValue(rt.name ?? '');
                              }}
                            >
                              Ubah nama
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              aria-label={`${rt.is_active ? 'Nonaktifkan' : 'Aktifkan'} ${rt.name ?? `RT ${String(rt.number).padStart(2, '0')}`}`}
                              onClick={() => setToggleTarget(rt)}
                            >
                              {rt.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                            </Button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DataPanel>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(renameTarget)} onOpenChange={(open) => !open && setRenameTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Ubah nama RT {renameTarget ? String(renameTarget.number).padStart(2, '0') : ''}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleRenameRt} className="space-y-4">
            <FormField
              label="Nama tampilan"
              hint="Kosongkan untuk memakai nama bawaan (RT dan nomornya). Nomor RT tidak dapat diubah."
            >
              <Input
                value={renameValue}
                maxLength={60}
                onChange={(e) => setRenameValue(e.target.value)}
                placeholder={
                  renameTarget ? `RT ${String(renameTarget.number).padStart(2, '0')}` : ''
                }
              />
            </FormField>
            <Button type="submit" className="w-full" loading={rtBusy}>
              {t('common.save')}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onOpenChange={(open) => !open && setToggleTarget(null)}
        title={`${toggleTarget?.is_active ? 'Nonaktifkan' : 'Aktifkan kembali'} ${toggleTarget?.name ?? (toggleTarget ? `RT ${String(toggleTarget.number).padStart(2, '0')}` : 'RT')}?`}
        description={
          toggleTarget?.is_active
            ? 'RT yang nonaktif tidak bisa diberi blok atau rumah baru dan tidak muncul di pilihan baru. Semua riwayat tetap tersimpan, dan RT dapat diaktifkan lagi kapan saja. RT tidak bisa dinonaktifkan selama masih ada keluarga atau Ketua RT yang aktif.'
            : 'RT akan muncul kembali di pilihan dan bisa diberi blok serta rumah baru.'
        }
        confirmLabel={toggleTarget?.is_active ? 'Nonaktifkan RT' : 'Aktifkan RT'}
        variant={toggleTarget?.is_active ? 'destructive' : 'primary'}
        loading={rtBusy}
        onConfirm={() => void handleToggleRt()}
      />

      <UnitCsvImportDialog open={csvOpen} onOpenChange={setCsvOpen} onImported={invalidateAll} />

      <Dialog
        open={Boolean(inviteResult)}
        onOpenChange={(open) => {
          if (!open) setInviteResult(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Kode Undangan Rumah {inviteResult?.unitLabel}</DialogTitle>
          </DialogHeader>
          {inviteResult ? (
            <div className="space-y-4">
              <Alert variant="warning" title="Simpan atau cetak kode sekarang">
                Kode hanya ditampilkan satu kali. Membuat kode baru akan menggantikan kode lama.
              </Alert>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-divider bg-surface-subtle p-3">
                <code
                  data-testid="unit-invite-code"
                  className="text-lg font-bold tracking-wider text-text"
                >
                  {inviteResult.code}
                </code>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    await navigator.clipboard.writeText(inviteResult.code);
                    setInviteCopied(true);
                  }}
                >
                  {inviteCopied ? (
                    <Check className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{inviteCopied ? t('common.copied') : t('common.copy')}</span>
                </Button>
              </div>
              <Button
                type="button"
                className="w-full"
                loading={pdfBusy}
                onClick={handleDownloadInvitePdf}
              >
                <FileDown className="h-4 w-4" aria-hidden="true" />
                <span>Unduh Kartu Undangan (PDF + QR)</span>
              </Button>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={rtDialog} onOpenChange={setRtDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah RT Baru</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddRt} className="space-y-4">
            <FormField label="Nomor RT (1–99)" required>
              <Input
                type="number"
                min={1}
                max={99}
                value={rtNum}
                onChange={(e) => setRtNum(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Nama tampilan">
              <Input
                placeholder="RT 04"
                value={rtName}
                onChange={(e) => setRtName(e.target.value)}
              />
            </FormField>
            <Button type="submit" className="w-full">
              {t('common.save')}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={blockDialog} onOpenChange={setBlockDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Blok Baru</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddBlock} className="space-y-4">
            <FormField label="RT" required>
              <Select value={blockRtId} onValueChange={setBlockRtId}>
                <SelectTrigger>
                  <SelectValue placeholder="Pilih RT" />
                </SelectTrigger>
                <SelectContent>
                  {rts
                    .filter((rt) => rt.is_active)
                    .map((rt) => (
                      <SelectItem key={rt.id} value={rt.id}>
                        {rt.name ?? `RT ${String(rt.number).padStart(2, '0')}`}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Kode Blok (mis. G)" required>
              <Input value={blockCode} onChange={(e) => setBlockCode(e.target.value)} required />
            </FormField>
            <FormField label="Nama Blok">
              <Input
                placeholder="Blok G"
                value={blockName}
                onChange={(e) => setBlockName(e.target.value)}
              />
            </FormField>
            <Button type="submit" className="w-full" disabled={!blockRtId || !blockCode}>
              {t('common.save')}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(moveTarget)}
        onOpenChange={(open) => {
          if (!open) setMoveTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              Ubah RT {moveTarget ? (moveTarget.name ?? `Blok ${moveTarget.code}`) : ''}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleMoveBlock} className="space-y-4">
            <p className="text-sm text-text-muted">
              Rumah, keluarga, dan warga yang masih tinggal di blok ini ikut pindah ke RT baru.
              Tagihan, pembayaran, dan laporan yang sudah ada tetap tercatat di RT lama. Ketua RT
              tidak berganti otomatis; atur di Manajemen Peran bila perlu.
            </p>
            <FormField label="RT baru" required>
              <Select value={moveRtId} onValueChange={setMoveRtId}>
                <SelectTrigger aria-label="RT baru">
                  <SelectValue placeholder="Pilih RT" />
                </SelectTrigger>
                <SelectContent>
                  {rts
                    .filter((rt) => rt.is_active && rt.id !== moveTarget?.rt_id)
                    .map((rt) => (
                      <SelectItem key={rt.id} value={rt.id}>
                        {rt.name ?? `RT ${String(rt.number).padStart(2, '0')}`}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </FormField>
            <Button type="submit" className="w-full" disabled={!moveRtId} loading={moving}>
              Pindahkan
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={unitDialog}
        onOpenChange={(open) => {
          setUnitDialog(open);
          if (!open) setUnitNumberError(false);
        }}
      >
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{t('structure.add_unit_title')}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddUnit} className="space-y-4">
            <FormField label={t('structure.block')} required>
              <Select
                value={unitBlockId}
                onValueChange={(value) => {
                  setUnitBlockId(value);
                  setUnitNumberError(false);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t('structure.select_block')} />
                </SelectTrigger>
                <SelectContent>
                  {blocks
                    .filter((b) => activeRtIds.has(b.rt_id))
                    .map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.name ?? t('structure.block_label', { code: b.code })}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField
              label={t('structure.unit_number')}
              hint={t('structure.unit_number_hint')}
              error={unitNumberError ? t('structure.invalid_unit_number') : undefined}
              required
            >
              <Input
                ref={unitNumberInput}
                value={unitNumber}
                onChange={(e) => {
                  setUnitNumber(e.target.value);
                  setUnitNumberError(false);
                }}
                required
              />
            </FormField>
            <FormField label={t('structure.occupancy')} required>
              <Select
                value={unitOcc}
                onValueChange={(v) =>
                  setUnitOcc(v as Database['public']['Enums']['occupancy_status'])
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="owner_occupied">
                    {t('enums.occupancy_status.owner_occupied')}
                  </SelectItem>
                  <SelectItem value="rented">{t('enums.occupancy_status.rented')}</SelectItem>
                  <SelectItem value="vacant">{t('enums.occupancy_status.vacant')}</SelectItem>
                  <SelectItem value="renovation">
                    {t('enums.occupancy_status.renovation')}
                  </SelectItem>
                  <SelectItem value="not_handed_over">
                    {t('enums.occupancy_status.not_handed_over')}
                  </SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <Button type="submit" className="w-full" disabled={!unitBlockId || !unitNumber}>
              {t('common.save')}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
