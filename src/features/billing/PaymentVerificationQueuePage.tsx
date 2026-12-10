import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  Check,
  FileText,
  RotateCw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { toAppError } from '@/lib/errors';
import { formatDate, formatDateTime } from '@/lib/format';
import {
  approvePayment,
  createPaymentProofSignedUrl,
  listPendingPaymentsQueue,
  rejectPayment,
} from './api';

const REJECT_PRESETS = [
  { code: 'amount_mismatch', label: 'Nominal tidak sesuai' },
  { code: 'unreadable', label: 'Bukti tidak terbaca' },
  { code: 'not_received', label: 'Transfer belum masuk' },
  { code: 'other', label: 'Lainnya' },
] as const;

export function PaymentVerificationQueuePage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const queueQuery = useQuery({
    queryKey: ['billing', 'pending-queue'],
    queryFn: listPendingPaymentsQueue,
  });

  const workspaceRef = useRef<HTMLElement | null>(null);
  const [rtFilter, setRtFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIdDraft, setSelectedIdDraft] = useState<string | null>(null);
  const [allocMapDraft, setAllocMapDraft] = useState<Record<string, string[]>>({});
  const [shortcutsEnabled, setShortcutsEnabled] = useState(true);

  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [proofUrls, setProofUrls] = useState<Record<string, string>>({});

  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectCode, setRejectCode] = useState<string>('amount_mismatch');
  const [rejectText, setRejectText] = useState('');
  const [processing, setProcessing] = useState(false);

  const filteredQueue = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (queueQuery.data ?? []).filter((item) => {
      if (rtFilter !== 'all' && String(item.rt_number) !== rtFilter) return false;
      if (
        q &&
        !item.unit_label.toLowerCase().includes(q) &&
        !item.payer_name.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [queueQuery.data, rtFilter, searchQuery]);

  const activeItem =
    filteredQueue.find((item) => item.id === selectedIdDraft) ?? filteredQueue[0] ?? null;

  const selectedBillIds = useMemo(() => {
    if (!activeItem) return [];
    return allocMapDraft[activeItem.id] ?? activeItem.allocations.map((a) => a.bill_id);
  }, [activeItem, allocMapDraft]);

  const allocatedTotal = useMemo(() => {
    if (!activeItem) return 0;
    return activeItem.allocations
      .filter((a) => selectedBillIds.includes(a.bill_id))
      .reduce((sum, a) => sum + a.amount, 0);
  }, [activeItem, selectedBillIds]);

  const firstProofPath = activeItem?.proof_paths[0] ?? '';

  useEffect(() => {
    if (!firstProofPath || proofUrls[firstProofPath]) return;
    let active = true;
    void createPaymentProofSignedUrl(firstProofPath)
      .then((url) => {
        if (active) {
          setProofUrls((prev) => ({ ...prev, [firstProofPath]: url }));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [firstProofPath, proofUrls]);

  const handleApprove = useCallback(async () => {
    if (!activeItem) return;
    setProcessing(true);
    try {
      const hasCustomAlloc = selectedBillIds.length !== activeItem.allocations.length;
      const receipt = await approvePayment(
        activeItem.id,
        hasCustomAlloc ? selectedBillIds.map((bill_id) => ({ bill_id })) : null,
      );
      toast.success(`Pembayaran disetujui. Kuitansi ${receipt.number} terbit.`);
      await queryClient.invalidateQueries({ queryKey: ['billing'] });
      await queryClient.invalidateQueries({ queryKey: ['finance'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setProcessing(false);
    }
  }, [activeItem, queryClient, selectedBillIds, t]);

  async function handleReject(e: React.FormEvent) {
    e.preventDefault();
    if (!activeItem) return;
    setProcessing(true);
    try {
      await rejectPayment(activeItem.id, rejectCode, rejectText);
      toast.success('Pembayaran ditolak dan tagihan dikembalikan ke belum bayar.');
      setRejectOpen(false);
      setRejectText('');
      await queryClient.invalidateQueries({ queryKey: ['billing'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setProcessing(false);
    }
  }

  useEffect(() => {
    const el = workspaceRef.current;
    if (!el || !shortcutsEnabled || rejectOpen || !activeItem) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (!el.contains(document.activeElement)) return;
      const tag = (e.target as HTMLElement | null)?.tagName ?? '';
      if (['INPUT', 'TEXTAREA', 'SELECT', 'OPTION'].includes(tag)) return;

      const key = e.key.toLowerCase();
      const currentIdx = filteredQueue.findIndex((i) => i.id === activeItem.id);
      if (key === 'j' && currentIdx < filteredQueue.length - 1) {
        const nextItem = filteredQueue[currentIdx + 1];
        if (nextItem) {
          e.preventDefault();
          setSelectedIdDraft(nextItem.id);
        }
      } else if (key === 'k' && currentIdx > 0) {
        const prevItem = filteredQueue[currentIdx - 1];
        if (prevItem) {
          e.preventDefault();
          setSelectedIdDraft(prevItem.id);
        }
      } else if (key === 'a') {
        e.preventDefault();
        void handleApprove();
      } else if (key === 'r') {
        e.preventDefault();
        setRejectOpen(true);
      }
    };

    el.addEventListener('keydown', onKeyDown);
    return () => el.removeEventListener('keydown', onKeyDown);
  }, [activeItem, filteredQueue, handleApprove, rejectOpen, shortcutsEnabled]);

  const rtNumbers = Array.from(
    new Set((queueQuery.data ?? []).map((i) => i.rt_number)),
  ).sort((a, b) => a - b);
  const signedProofUrl = firstProofPath ? proofUrls[firstProofPath] : undefined;
  const isPdf = firstProofPath.toLowerCase().endsWith('.pdf');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link to="/admin/tagihan">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Tagihan</span>
          </Link>
        </Button>
        <div className="flex items-center gap-2 text-sm">
          <label htmlFor="queue-shortcuts-toggle" className="cursor-pointer text-text-muted">
            Pintasan keyboard (J/K/A/R)
          </label>
          <Switch
            id="queue-shortcuts-toggle"
            checked={shortcutsEnabled}
            onCheckedChange={setShortcutsEnabled}
          />
        </div>
      </div>

      <PageHeader
        title={`Verifikasi Pembayaran (${filteredQueue.length} menunggu)`}
        subtitle="Periksa bukti transfer warga sebelum menerbitkan kuitansi dan mencatat kas."
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <Input
          aria-label="Cari rumah atau nama warga"
          placeholder="Cari rumah (C-12) atau pengirim..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
        />
        <Select value={rtFilter} onValueChange={setRtFilter}>
          <SelectTrigger aria-label="Filter RT">
            <SelectValue placeholder="Semua RT" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Semua RT</SelectItem>
            {rtNumbers.map((num) => (
              <SelectItem key={num} value={String(num)}>
                RT {String(num).padStart(2, '0')}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {queueQuery.isLoading ? (
        <Skeleton className="h-72 w-full" />
      ) : filteredQueue.length === 0 ? (
        <EmptyState
          icon={<Check className="h-6 w-6" aria-hidden="true" />}
          title="Antrean verifikasi kosong"
          description="Semua bukti transfer sudah selesai diperiksa."
        />
      ) : (
        <section
          ref={workspaceRef}
          className="grid gap-4 lg:grid-cols-12"
          aria-label="Panel verifikasi pembayaran"
        >
          <div className="space-y-2 lg:col-span-5">
            {filteredQueue.map((item) => {
              const isSelected = activeItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedIdDraft(item.id)}
                  className={`w-full rounded-[12px] border p-3.5 text-left transition-colors ${
                    isSelected
                      ? 'border-action bg-action-soft'
                      : 'border-divider bg-surface hover:bg-surface-subtle'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-text">
                      {item.unit_label} · {item.payer_name}
                    </span>
                    <span className="num text-sm font-bold text-text">
                      <Money amount={item.amount} />
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-text-muted">
                    RT {String(item.rt_number).padStart(2, '0')} ·{' '}
                    {formatDateTime(item.created_at)}
                  </p>
                </button>
              );
            })}
          </div>

          {activeItem ? (
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="text-base">
                  {activeItem.unit_label} · {activeItem.payer_name} · RT{' '}
                  {String(activeItem.rt_number).padStart(2, '0')}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-2 text-sm sm:grid-cols-2">
                  <div>
                    <span className="text-text-muted">Nominal transfer: </span>
                    <strong className="num">
                      <Money amount={activeItem.amount} />
                    </strong>
                  </div>
                  <div>
                    <span className="text-text-muted">Tanggal & bank: </span>
                    <strong>
                      {activeItem.transfer_date ? formatDate(activeItem.transfer_date) : '—'}
                      {activeItem.sender_bank ? ` · ${activeItem.sender_bank}` : ''}
                    </strong>
                  </div>
                </div>

                <div className="space-y-2 rounded-[10px] border border-divider p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">Bukti Transfer</span>
                    {!isPdf ? (
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label="Perkecil"
                          onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                        >
                          <ZoomOut className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label="Perbesar"
                          onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))}
                        >
                          <ZoomIn className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          aria-label="Putar gambar"
                          onClick={() => setRotation((r) => (r + 90) % 360)}
                        >
                          <RotateCw className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  <div className="flex min-h-40 items-center justify-center overflow-auto rounded-[8px] bg-surface-subtle p-2">
                    {!signedProofUrl ? (
                      <span className="text-sm text-text-muted">Memuat bukti transfer...</span>
                    ) : isPdf ? (
                      <Button asChild variant="outline">
                        <a href={signedProofUrl} target="_blank" rel="noopener noreferrer">
                          <FileText className="h-4 w-4" aria-hidden="true" />
                          <span>Buka Bukti PDF</span>
                        </a>
                      </Button>
                    ) : (
                      <img
                        src={signedProofUrl}
                        alt={`Bukti transfer ${activeItem.unit_label}`}
                        className="max-h-72 object-contain transition-transform"
                        style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
                      />
                    )}
                  </div>
                </div>

                <div className="space-y-2 rounded-[10px] border border-divider p-3">
                  <p className="text-sm font-medium text-text">
                    Alokasi Tagihan (Terpilih <Money amount={allocatedTotal} />)
                  </p>
                  {activeItem.allocations.map((alloc) => {
                    const checked = selectedBillIds.includes(alloc.bill_id);
                    const boxId = `alloc-${activeItem.id}-${alloc.bill_id}`;
                    return (
                      <div key={alloc.bill_id} className="flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2">
                          <Checkbox
                            id={boxId}
                            checked={checked}
                            onCheckedChange={(next) => {
                              const nextIds = next
                                ? [...selectedBillIds, alloc.bill_id]
                                : selectedBillIds.filter((id) => id !== alloc.bill_id);
                              setAllocMapDraft((prev) => ({ ...prev, [activeItem.id]: nextIds }));
                            }}
                          />
                          <label htmlFor={boxId} className="cursor-pointer">
                            {alloc.description || 'Tagihan'}
                          </label>
                        </div>
                        <span className="num font-medium">
                          <Money amount={alloc.amount} />
                        </span>
                      </div>
                    );
                  })}
                  {activeItem.amount > allocatedTotal ? (
                    <p className="text-xs text-info-text">
                      Kelebihan <Money amount={activeItem.amount - allocatedTotal} /> akan
                      masuk ke saldo deposit rumah.
                    </p>
                  ) : null}
                </div>

                <div className="flex flex-wrap gap-3">
                  <Button
                    type="button"
                    size="lg"
                    variant="primary"
                    className="flex-1"
                    loading={processing}
                    onClick={handleApprove}
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>Setujui{shortcutsEnabled ? ' (A)' : ''}</span>
                  </Button>
                  <Button
                    type="button"
                    size="lg"
                    variant="destructive"
                    className="flex-1"
                    disabled={processing}
                    onClick={() => setRejectOpen(true)}
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    <span>Tolak{shortcutsEnabled ? ' (R)' : ''}</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}
        </section>
      )}

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tolak Pembayaran</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleReject} className="space-y-4">
            <FormField label="Alasan utama" required>
              <Select value={rejectCode} onValueChange={setRejectCode}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REJECT_PRESETS.map((preset) => (
                    <SelectItem key={preset.code} value={preset.code}>
                      {preset.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Catatan tambahan untuk warga (opsional)">
              <Textarea
                rows={3}
                value={rejectText}
                onChange={(e) => setRejectText(e.target.value)}
                placeholder="Contoh: Mohon foto ulang dengan tanggal transaksi terlihat."
              />
            </FormField>

            <Button type="submit" variant="destructive" size="lg" className="w-full" loading={processing}>
              Konfirmasi Penolakan
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
