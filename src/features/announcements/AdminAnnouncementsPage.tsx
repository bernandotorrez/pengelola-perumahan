import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bold,
  CircleCheck,
  CircleSlash,
  Clock,
  Italic,
  Link2,
  List,
  Megaphone,
  Pin,
  Plus,
} from '@/components/icons';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { SafeMarkdown } from '@/components/common/SafeMarkdown';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FileUpload } from '@/components/ui/file-upload';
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
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { hasAnyRole, hasRole } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import {
  archiveAnnouncement,
  createAndPublishAnnouncement,
  getAnnouncementReadStats,
  listAnnouncements,
  publishExistingAnnouncement,
  saveAnnouncementDraft,
  uploadAnnouncementAttachment,
  type AnnouncementCategory,
  type AppRole,
  type AudienceType,
} from './api';

const TARGET_ROLES: Array<{ value: AppRole; label: string }> = [
  { value: 'ketua_rt', label: 'Ketua RT' },
  { value: 'bendahara', label: 'Bendahara' },
  { value: 'sekretaris', label: 'Sekretaris' },
  { value: 'ketua_rw', label: 'Ketua Paguyuban' },
  { value: 'koordinator_security', label: 'Koordinator Security' },
  { value: 'security', label: 'Petugas Security' },
];

export function AdminAnnouncementsPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  const estateId = claims?.estate_id ?? '';
  const isGlobalPublisher = hasAnyRole(claims, ['super_admin', 'ketua_rw', 'sekretaris']);
  const isSecurityCoordinatorOnly =
    !isGlobalPublisher && !hasRole(claims, 'ketua_rt') && hasRole(claims, 'koordinator_security');
  const rtScopes = claims?.rt_scopes ?? [];

  const listQuery = useQuery({
    queryKey: ['announcements', 'admin'],
    queryFn: listAnnouncements,
  });

  const rtsQuery = useQuery({
    queryKey: ['structure', 'rts'],
    queryFn: async () => {
      const { data, error } = await supabase.from('rts').select('id, number, name').order('number');
      if (error) throw error;
      return data ?? [];
    },
  });

  const blocksQuery = useQuery({
    queryKey: ['structure', 'blocks'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('blocks')
        .select('id, code, name')
        .order('sort_order')
        .order('code');
      if (error) throw error;
      return data ?? [];
    },
  });

  const bodyRef = useRef<HTMLTextAreaElement | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [bodyMd, setBodyMd] = useState('');
  const [category, setCategory] = useState<AnnouncementCategory>(
    isSecurityCoordinatorOnly ? 'security' : 'general',
  );
  const [audienceType, setAudienceType] = useState<AudienceType>(
    isGlobalPublisher || isSecurityCoordinatorOnly ? 'all' : 'rts',
  );
  const [selectedRts, setSelectedRts] = useState<string[]>(rtScopes);
  const [selectedBlocks, setSelectedBlocks] = useState<string[]>([]);
  const [selectedRoles, setSelectedRoles] = useState<AppRole[]>([]);
  const [isPinned, setIsPinned] = useState(false);
  const [sendPush, setSendPush] = useState(true);
  const [scheduleAt, setScheduleAt] = useState('');
  const [expiresAt, setExpiresAt] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [submitMode, setSubmitMode] = useState<'publish' | 'draft'>('publish');

  const [statsDialog, setStatsDialog] = useState<{
    title: string;
    stats: { read_users: number; read_units: number; audience_units: number };
  } | null>(null);

  const availableRts = (rtsQuery.data ?? []).filter(
    (rt) => isGlobalPublisher || isSecurityCoordinatorOnly || rtScopes.includes(rt.id),
  );

  function insertMarkdown(before: string, after = '', placeholder = 'teks') {
    const el = bodyRef.current;
    if (!el) {
      setBodyMd((prev) => `${prev}${before}${placeholder}${after}`);
      return;
    }
    const start = el.selectionStart ?? bodyMd.length;
    const end = el.selectionEnd ?? bodyMd.length;
    const selected = bodyMd.slice(start, end) || placeholder;
    const next = `${bodyMd.slice(0, start)}${before}${selected}${after}${bodyMd.slice(end)}`;
    setBodyMd(next);
    requestAnimationFrame(() => {
      el.focus();
      const cursor = start + before.length + selected.length;
      el.setSelectionRange(cursor, cursor);
    });
  }

  function resetForm() {
    setTitle('');
    setBodyMd('');
    setFiles([]);
    setScheduleAt('');
    setExpiresAt('');
    setIsPinned(false);
    setSelectedBlocks([]);
    setSelectedRoles([]);
  }

  async function handleSaveOrPublish(e: React.FormEvent) {
    e.preventDefault();
    if (!estateId || title.trim().length < 3 || !bodyMd.trim()) {
      toast.error('Judul (min. 3 karakter) dan isi pengumuman wajib diisi.');
      return;
    }
    const effectiveAudienceType =
      isGlobalPublisher || isSecurityCoordinatorOnly ? audienceType : 'rts';
    if (effectiveAudienceType === 'rts' && selectedRts.length === 0) {
      toast.error('Pilih minimal satu RT tujuan.');
      return;
    }
    if (effectiveAudienceType === 'blocks' && selectedBlocks.length === 0) {
      toast.error('Pilih minimal satu blok tujuan.');
      return;
    }
    if (effectiveAudienceType === 'roles' && selectedRoles.length === 0) {
      toast.error('Pilih minimal satu peran tujuan.');
      return;
    }

    setSaving(true);
    try {
      const newId = crypto.randomUUID();
      const uploadedPaths: string[] = [];
      for (const file of files) {
        const path = await uploadAnnouncementAttachment(estateId, newId, file);
        uploadedPaths.push(path);
      }

      const payload = {
        id: newId,
        estateId,
        title,
        bodyMd,
        category: isSecurityCoordinatorOnly ? 'security' : category,
        audienceType: effectiveAudienceType,
        audienceRtIds: selectedRts,
        audienceBlockIds: selectedBlocks,
        audienceRoles: selectedRoles,
        attachmentPaths: uploadedPaths,
        isPinned,
        sendPush,
        publishAt: scheduleAt ? new Date(scheduleAt).toISOString() : null,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      };

      if (submitMode === 'draft') {
        await saveAnnouncementDraft(payload);
        toast.success('Draf pengumuman berhasil disimpan.');
      } else {
        await createAndPublishAnnouncement(payload);
        toast.success(
          scheduleAt ? 'Pengumuman dijadwalkan untuk terbit.' : 'Pengumuman berhasil diterbitkan.',
        );
      }

      setComposeOpen(false);
      resetForm();
      void queryClient.invalidateQueries({ queryKey: ['announcements'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  async function handlePublishDraft(id: string) {
    try {
      await publishExistingAnnouncement(id);
      toast.success('Pengumuman berhasil diterbitkan.');
      void queryClient.invalidateQueries({ queryKey: ['announcements'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    }
  }

  async function handleArchive(id: string) {
    try {
      await archiveAnnouncement(id);
      toast.success('Pengumuman diarsipkan.');
      void queryClient.invalidateQueries({ queryKey: ['announcements'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    }
  }

  async function handleOpenStats(id: string, annTitle: string) {
    try {
      const stats = await getAnnouncementReadStats(id);
      setStatsDialog({ title: annTitle, stats });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    }
  }

  const announcements = listQuery.data ?? [];
  const countByStatus = (status: string) => announcements.filter((ann) => ann.status === status).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kelola Pengumuman"
        subtitle="Terbitkan informasi resmi warga perumahan atau khusus RT tertentu."
        actions={
          <Button type="button" size="sm" onClick={() => setComposeOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Buat Pengumuman</span>
          </Button>
        }
      />

      {listQuery.isLoading ? (
        <Skeleton className="h-44 w-full" />
      ) : announcements.length === 0 ? (
        <EmptyState
          icon={<Megaphone className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada pengumuman"
        />
      ) : (
        <>
          <StatGrid>
            <StatCard
              label="Terbit"
              value={countByStatus('published')}
              icon={CircleCheck}
              tone="success"
            />
            <StatCard label="Dijadwalkan" value={countByStatus('scheduled')} icon={Clock} tone="info" />
            <StatCard label="Draf" value={countByStatus('draft')} icon={Megaphone} tone="warning" />
            <StatCard label="Diarsipkan" value={countByStatus('archived')} icon={CircleSlash} />
          </StatGrid>
          <DataPanel title="Daftar pengumuman" count={announcements.length} flush>
            <div {...scrollRegionProps('Tabel pengumuman')}>
              <table className="sp-table sp-table--stack">
                <thead>
                  <tr>
                    <th scope="col">Judul</th>
                    <th scope="col">Kategori</th>
                    <th scope="col">Status</th>
                    <th scope="col">Waktu</th>
                    <th scope="col">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {announcements.map((ann) => (
                    <tr key={ann.id}>
                      <td data-label="Judul" className="min-w-0">
                        <span className="flex items-center gap-2 font-semibold text-text">
                          {ann.is_pinned ? (
                            <Pin className="h-4 w-4 shrink-0 text-action" aria-label="Disematkan" />
                          ) : null}
                          {ann.title}
                        </span>
                      </td>
                      <td data-label="Kategori">{t(`enums.announcement_category.${ann.category}`)}</td>
                      <td data-label="Status">
                        <StatusBadge domain="publish" value={ann.status} />
                      </td>
                      <td data-label="Waktu" className="text-sm text-text-muted">
                        {ann.published_at
                          ? `Terbit ${formatDateTime(ann.published_at)}`
                          : ann.publish_at
                            ? `Dijadwalkan ${formatDateTime(ann.publish_at)}`
                            : `Dibuat ${formatDateTime(ann.created_at)}`}
                      </td>
                      <td data-label="Aksi">
                        <div className="flex flex-wrap items-center justify-end gap-2 md:justify-start">
                          {ann.status === 'draft' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="primary"
                              onClick={() => handlePublishDraft(ann.id)}
                            >
                              Terbitkan
                            </Button>
                          ) : null}
                          {ann.status === 'published' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenStats(ann.id, ann.title)}
                            >
                              Statistik Baca
                            </Button>
                          ) : null}
                          {ann.status !== 'archived' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => handleArchive(ann.id)}
                            >
                              Arsipkan
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DataPanel>
        </>
      )}

      <Dialog open={composeOpen} onOpenChange={setComposeOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Buat Pengumuman Resmi</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveOrPublish} className="space-y-4">
            <FormField label="Judul pengumuman" required>
              <Input
                value={title}
                maxLength={120}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </FormField>

            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Kategori">
                <Select
                  value={category}
                  disabled={isSecurityCoordinatorOnly}
                  onValueChange={(v) => setCategory(v as AnnouncementCategory)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="general">Umum</SelectItem>
                    <SelectItem value="finance">Keuangan</SelectItem>
                    <SelectItem value="security">Keamanan</SelectItem>
                    <SelectItem value="event">Kegiatan</SelectItem>
                    <SelectItem value="cleanliness">Kebersihan</SelectItem>
                    <SelectItem value="emergency">Darurat</SelectItem>
                    <SelectItem value="other">Lainnya</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>

              <FormField label="Audiens tujuan">
                <Select
                  value={audienceType}
                  disabled={!isGlobalPublisher && !isSecurityCoordinatorOnly}
                  onValueChange={(v) => setAudienceType(v as AudienceType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {isGlobalPublisher || isSecurityCoordinatorOnly ? (
                      <SelectItem value="all">Semua warga KIR 2</SelectItem>
                    ) : null}
                    <SelectItem value="rts">RT tertentu</SelectItem>
                    {isGlobalPublisher ? (
                      <>
                        <SelectItem value="blocks">Blok tertentu</SelectItem>
                        <SelectItem value="roles">Peran pengurus tertentu</SelectItem>
                      </>
                    ) : null}
                  </SelectContent>
                </Select>
              </FormField>
            </div>

            {audienceType === 'rts' ? (
              <div className="space-y-2 rounded-xl border border-divider p-3">
                <p className="text-sm font-medium text-text">Pilih RT tujuan</p>
                <div className="flex flex-wrap gap-4">
                  {availableRts.map((rt) => {
                    const checked = selectedRts.includes(rt.id);
                    return (
                      <label key={rt.id} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(next) => {
                            setSelectedRts((prev) =>
                              next ? [...prev, rt.id] : prev.filter((id) => id !== rt.id),
                            );
                          }}
                        />
                        <span>{rt.name ?? `RT ${String(rt.number).padStart(2, '0')}`}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {audienceType === 'blocks' ? (
              <div className="space-y-2 rounded-xl border border-divider p-3">
                <p className="text-sm font-medium text-text">Pilih blok tujuan</p>
                <div className="flex flex-wrap gap-4">
                  {(blocksQuery.data ?? []).map((blk) => {
                    const checked = selectedBlocks.includes(blk.id);
                    return (
                      <label key={blk.id} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(next) => {
                            setSelectedBlocks((prev) =>
                              next ? [...prev, blk.id] : prev.filter((id) => id !== blk.id),
                            );
                          }}
                        />
                        <span>{blk.name ?? `Blok ${blk.code}`}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {audienceType === 'roles' ? (
              <div className="space-y-2 rounded-xl border border-divider p-3">
                <p className="text-sm font-medium text-text">Pilih peran tujuan</p>
                <div className="flex flex-wrap gap-4">
                  {TARGET_ROLES.map((r) => {
                    const checked = selectedRoles.includes(r.value);
                    return (
                      <label key={r.value} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(next) => {
                            setSelectedRoles((prev) =>
                              next ? [...prev, r.value] : prev.filter((val) => val !== r.value),
                            );
                          }}
                        />
                        <span>{t(`enums.app_role.${r.value}`, r.label)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <Tabs defaultValue="write">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <TabsList>
                  <TabsTrigger value="write">Tulis (Markdown)</TabsTrigger>
                  <TabsTrigger value="preview">Pratinjau</TabsTrigger>
                </TabsList>
                <div className="flex items-center gap-1" role="toolbar" aria-label="Format teks">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label="Tebal"
                    onClick={() => insertMarkdown('**', '**', 'teks tebal')}
                  >
                    <Bold className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label="Miring"
                    onClick={() => insertMarkdown('_', '_', 'teks miring')}
                  >
                    <Italic className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label="Daftar poin"
                    onClick={() => insertMarkdown('\n- ', '', 'Butir pengumuman')}
                  >
                    <List className="h-4 w-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label="Sisipkan tautan"
                    onClick={() => insertMarkdown('[', '](https://kir2.id)', 'judul tautan')}
                  >
                    <Link2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
              <TabsContent value="write">
                <Textarea
                  ref={bodyRef}
                  aria-label="Isi pengumuman (Markdown)"
                  rows={6}
                  value={bodyMd}
                  onChange={(e) => setBodyMd(e.target.value)}
                  placeholder="Tulis pengumuman lengkap di sini..."
                />
              </TabsContent>
              <TabsContent value="preview">
                <div className="min-h-32 rounded-xl border border-divider bg-surface-subtle p-4">
                  <SafeMarkdown content={bodyMd || '_Belum ada isi pengumuman._'} />
                </div>
              </TabsContent>
            </Tabs>

            <FormField label="Lampiran (foto atau PDF, maks 5 file · 10 MB)">
              <FileUpload
                accept={['image/jpeg', 'image/png', 'image/webp', 'application/pdf']}
                maxBytes={10 * 1024 * 1024}
                maxFiles={5}
                value={files}
                onChange={setFiles}
              />
            </FormField>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-center justify-between rounded-xl border border-divider px-3 py-2 text-sm">
                <label htmlFor="ann-pin" className="cursor-pointer font-medium">
                  Sematkan di atas (maks. 3)
                </label>
                <Switch id="ann-pin" checked={isPinned} onCheckedChange={setIsPinned} />
              </div>
              <div className="flex items-center justify-between rounded-xl border border-divider px-3 py-2 text-sm">
                <label htmlFor="ann-push" className="cursor-pointer font-medium">
                  Kirim notifikasi push
                </label>
                <Switch id="ann-push" checked={sendPush} onCheckedChange={setSendPush} />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Jadwalkan terbit (opsional)" hint="Kosongkan untuk terbit sekarang.">
                <Input
                  type="datetime-local"
                  value={scheduleAt}
                  onChange={(e) => setScheduleAt(e.target.value)}
                />
              </FormField>
              <FormField label="Kedaluwarsa pada (opsional)">
                <Input
                  type="datetime-local"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                />
              </FormField>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="submit"
                variant="outline"
                size="lg"
                className="sm:flex-1"
                disabled={saving}
                onClick={() => setSubmitMode('draft')}
              >
                Simpan sebagai Draf
              </Button>
              <Button
                type="submit"
                size="lg"
                className="sm:flex-1"
                loading={saving && submitMode === 'publish'}
                onClick={() => setSubmitMode('publish')}
              >
                {scheduleAt ? 'Simpan & Jadwalkan' : 'Terbitkan Sekarang'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(statsDialog)} onOpenChange={() => setStatsDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Statistik Pembaca: {statsDialog?.title}</DialogTitle>
          </DialogHeader>
          {statsDialog ? (
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl border border-divider p-3">
                <p className="num text-xl font-bold text-text">{statsDialog.stats.read_users}</p>
                <p className="text-xs text-text-muted">Akun membaca</p>
              </div>
              <div className="rounded-xl border border-divider p-3">
                <p className="num text-xl font-bold text-text">{statsDialog.stats.read_units}</p>
                <p className="text-xs text-text-muted">Rumah membaca</p>
              </div>
              <div className="rounded-xl border border-divider p-3">
                <p className="num text-xl font-bold text-text">
                  {statsDialog.stats.audience_units}
                </p>
                <p className="text-xs text-text-muted">Target rumah</p>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
