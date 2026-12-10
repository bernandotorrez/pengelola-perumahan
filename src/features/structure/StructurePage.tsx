import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Check, Copy, FileDown, KeyRound, Plus, Upload } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
import { toAppError } from '@/lib/errors';
import {
  createBlock,
  createRt,
  createUnit,
  generateUnitInviteCode,
  listBlocks,
  listRts,
  listUnits,
  updateUnit,
  type UnitRow,
} from './api';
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

  const [rtDialog, setRtDialog] = useState(false);
  const [rtNum, setRtNum] = useState('');
  const [rtName, setRtName] = useState('');

  const [blockDialog, setBlockDialog] = useState(false);
  const [blockRtId, setBlockRtId] = useState('');
  const [blockCode, setBlockCode] = useState('');
  const [blockName, setBlockName] = useState('');

  const [unitDialog, setUnitDialog] = useState(false);
  const [unitBlockId, setUnitBlockId] = useState('');
  const [unitNumber, setUnitNumber] = useState('');
  const [unitOcc, setUnitOcc] =
    useState<Database['public']['Enums']['occupancy_status']>('owner_occupied');

  const rtsQuery = useQuery({ queryKey: ['structure', 'rts'], queryFn: listRts });
  const blocksQuery = useQuery({ queryKey: ['structure', 'blocks'], queryFn: listBlocks });
  const unitsQuery = useQuery({ queryKey: ['structure', 'units'], queryFn: listUnits });

  function invalidateAll() {
    void queryClient.invalidateQueries({ queryKey: ['structure'] });
  }

  const rts = rtsQuery.data ?? [];
  const blocks = blocksQuery.data ?? [];
  const units = unitsQuery.data ?? [];

  const rtById = new Map(rts.map((r) => [r.id, r]));
  const blockById = new Map(blocks.map((b) => [b.id, b]));

  const filteredUnits = units.filter((u) => {
    if (rtFilter !== 'all' && u.rt_id !== rtFilter) return false;
    if (search.trim() && !u.label.toLowerCase().includes(search.trim().toLowerCase())) return false;
    return true;
  });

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
      toast.success('Rumah berhasil ditambahkan.');
      setUnitNumber('');
      setUnitDialog(false);
      invalidateAll();
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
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

      <Tabs value={tab} onValueChange={(v) => setTab(v as 'units' | 'blocks' | 'rts')}>
        <TabsList>
          <TabsTrigger value="units">Rumah ({units.length})</TabsTrigger>
          <TabsTrigger value="blocks">Blok ({blocks.length})</TabsTrigger>
          <TabsTrigger value="rts">RT ({rts.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="units" className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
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
          </div>

          {isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : filteredUnits.length === 0 ? (
            <EmptyState
              icon={<Building2 className="h-6 w-6" aria-hidden="true" />}
              title="Belum ada rumah yang sesuai"
            />
          ) : (
            <div className="overflow-x-auto rounded-[14px] border border-divider bg-surface">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-divider bg-surface-subtle text-text-muted">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Unit</th>
                    <th className="px-4 py-3 font-semibold">RT</th>
                    <th className="px-4 py-3 font-semibold">Status Hunian</th>
                    <th className="px-4 py-3 font-semibold">Penanggung</th>
                    <th className="px-4 py-3 font-semibold">Ditagih IPL</th>
                    <th className="px-4 py-3 font-semibold">Undangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-divider">
                  {filteredUnits.map((unit) => {
                    const rt = rtById.get(unit.rt_id);
                    return (
                      <tr key={unit.id}>
                        <td className="num px-4 py-3 font-semibold text-text">{unit.label}</td>
                        <td className="px-4 py-3 text-text-muted">
                          {rt ? `RT ${String(rt.number).padStart(2, '0')}` : '-'}
                        </td>
                        <td className="px-4 py-3 text-text">
                          {t(`enums.occupancy_status.${unit.occupancy_status}`)}
                        </td>
                        <td className="px-4 py-3 text-text-muted">
                          {unit.billing_party === 'tenant' ? 'Penyewa' : 'Pemilik'}
                        </td>
                        <td className="px-4 py-3">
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
                        <td className="px-4 py-3">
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
          )}
        </TabsContent>

        <TabsContent value="blocks" className="space-y-4">
          {canEdit ? (
            <div className="flex justify-end">
              <Button type="button" size="sm" onClick={() => setBlockDialog(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Tambah Blok</span>
              </Button>
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {blocks.map((blk) => {
              const rt = rtById.get(blk.rt_id);
              return (
                <Card key={blk.id}>
                  <CardHeader className="pb-2">
                    <CardTitle>{blk.name ?? `Blok ${blk.code}`}</CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm text-text-muted">
                    Kode: <strong className="text-text">{blk.code}</strong> ·{' '}
                    {rt ? `RT ${String(rt.number).padStart(2, '0')}` : '-'}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="rts" className="space-y-4">
          {canEdit ? (
            <div className="flex justify-end">
              <Button type="button" size="sm" onClick={() => setRtDialog(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Tambah RT</span>
              </Button>
            </div>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-3">
            {rts.map((rt) => (
              <Card key={rt.id}>
                <CardHeader>
                  <CardTitle>{rt.name ?? `RT ${String(rt.number).padStart(2, '0')}`}</CardTitle>
                </CardHeader>
                <CardContent className="num text-sm text-text-muted">
                  Nomor RT: {String(rt.number).padStart(2, '0')}
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>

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
              <div className="flex items-center justify-between gap-2 rounded-[10px] border border-divider bg-surface-subtle p-3">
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
                  {rts.map((rt) => (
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

      <Dialog open={unitDialog} onOpenChange={setUnitDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Rumah Baru</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddUnit} className="space-y-4">
            <FormField label="Blok" required>
              <Select value={unitBlockId} onValueChange={setUnitBlockId}>
                <SelectTrigger>
                  <SelectValue placeholder="Pilih Blok" />
                </SelectTrigger>
                <SelectContent>
                  {blocks.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name ?? `Blok ${b.code}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Nomor Rumah (mis. 15 atau 15A)" required>
              <Input value={unitNumber} onChange={(e) => setUnitNumber(e.target.value)} required />
            </FormField>
            <FormField label="Status Hunian" required>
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
                  <SelectItem value="owner_occupied">Dihuni pemilik</SelectItem>
                  <SelectItem value="rented">Dikontrakkan</SelectItem>
                  <SelectItem value="vacant">Kosong</SelectItem>
                  <SelectItem value="renovation">Renovasi</SelectItem>
                  <SelectItem value="not_handed_over">Belum serah terima</SelectItem>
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
