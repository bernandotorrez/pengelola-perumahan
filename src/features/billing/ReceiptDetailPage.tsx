import QRCode from 'qrcode';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, Ban, CheckCircle2, Download } from '@/components/icons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/layout/PageHeader';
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
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDateTime, formatRupiah } from '@/lib/format';
import { hasAnyRole } from '@/lib/permissions';
import { BillBreakdown } from './BillBreakdown';
import { receiptInstallment } from './installments';
import { getReceiptById, voidReceipt, type ReceiptSnapshotData } from './api';

export function ReceiptDetailPage({ receiptId }: { receiptId: string }) {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  const canVoid = hasAnyRole(claims, ['bendahara', 'ketua_rw', 'super_admin']);
  const receiptQuery = useQuery({
    queryKey: ['billing', 'receipt', receiptId],
    queryFn: () => getReceiptById(receiptId),
  });

  const receipt = receiptQuery.data;
  const verifyUrl = receipt
    ? `${window.location.origin}/verifikasi/kuitansi/${receipt.public_code}`
    : '';
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [downloading, setDownloading] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [voiding, setVoiding] = useState(false);

  useEffect(() => {
    if (!verifyUrl) return;
    let active = true;
    void QRCode.toDataURL(verifyUrl, { margin: 1, width: 180 }).then((url) => {
      if (active) setQrDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [verifyUrl]);

  if (receiptQuery.isLoading) {
    return <Skeleton className="h-64 w-full" />;
  }

  if (!receipt) {
    return (
      <div className="space-y-4">
        <Button asChild variant="ghost" size="sm">
          <Link to="/tagihan/riwayat">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Riwayat</span>
          </Link>
        </Button>
        <EmptyState title="Kuitansi tidak ditemukan" />
      </div>
    );
  }

  const snapshot = receipt.snapshot as unknown as ReceiptSnapshotData;

  async function handleDownloadPdf() {
    if (!receipt) return;
    setDownloading(true);
    try {
      const { generateReceiptPdfBlob } = await import('./ReceiptPdf');
      const blob = await generateReceiptPdfBlob(receipt, snapshot, verifyUrl);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${receipt.number.replaceAll('/', '-')}.pdf`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setDownloading(false);
    }
  }

  async function handleVoidSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!receipt || !voidReason.trim()) return;
    setVoiding(true);
    try {
      const outcome = await voidReceipt(receipt.id, voidReason);
      toast.success(
        outcome === 'pending_approval'
          ? 'Pembatalan dikirim untuk persetujuan. Kuitansi baru dibatalkan setelah disetujui; lihat di menu Persetujuan.'
          : 'Kuitansi berhasil dibatalkan (void).',
      );
      setVoidOpen(false);
      setVoidReason('');
      await queryClient.invalidateQueries({ queryKey: ['billing'] });
      await queryClient.invalidateQueries({ queryKey: ['finance'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setVoiding(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button asChild variant="ghost" size="sm">
          <Link to="/tagihan/riwayat">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Riwayat</span>
          </Link>
        </Button>
        <div className="flex flex-wrap gap-2">
          {canVoid && !receipt.voided_at ? (
            <Button
              type="button"
              size="sm"
              variant="destructive"
              onClick={() => setVoidOpen(true)}
            >
              <Ban className="h-4 w-4" aria-hidden="true" />
              <span>Batalkan Kuitansi</span>
            </Button>
          ) : null}
          <Button type="button" size="sm" loading={downloading} onClick={handleDownloadPdf}>
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Unduh PDF Kuitansi</span>
          </Button>
        </div>
      </div>

      <PageHeader
        title={`Kuitansi ${receipt.number}`}
        subtitle={`Diterbitkan ${formatDateTime(receipt.issued_at)}`}
      />

      {receipt.voided_at ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-danger-solid bg-danger-soft p-4 text-sm font-semibold text-danger-text"
        >
          <Ban className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>DIBATALKAN — {receipt.void_reason || 'Kuitansi tidak berlaku'}</span>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-xl bg-success-soft px-4 py-3 text-sm font-semibold text-success-text">
          <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span>Kuitansi Resmi & Sah</span>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{snapshot.estate}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-2 text-sm sm:grid-cols-2">
            <p>
              <span className="text-text-muted">Rumah: </span>
              <strong>{snapshot.unit_label}</strong>
            </p>
            <p>
              <span className="text-text-muted">Pembayar: </span>
              <strong>{snapshot.payer_name}</strong>
            </p>
            <p>
              <span className="text-text-muted">Metode: </span>
              <strong>{t(`enums.payment_method.${snapshot.method}`, snapshot.method)}</strong>
            </p>
            <p>
              <span className="text-text-muted">Verifikator: </span>
              <strong>{snapshot.verifier_name}</strong>
            </p>
          </div>

          <div className="border-t border-divider pt-3 space-y-2 text-sm">
            {(snapshot.items ?? []).map((item) => (
              <div key={item.bill_id}>
                <div className="flex justify-between">
                  <span>{item.label}</span>
                  <span className="num font-medium">
                    <Money amount={item.amount} />
                  </span>
                </div>
                {(() => {
                  const inst = receiptInstallment(item);
                  return inst ? (
                    <p className="mt-0.5 text-sm text-text-muted">
                      <strong className="text-text">{t('installments.historyBadge', { number: inst.number })}</strong>
                      {' · '}
                      {inst.settled
                        ? t('installments.historySettled')
                        : t('installments.historyRemaining', { amount: formatRupiah(inst.remaining) })}
                    </p>
                  ) : null;
                })()}
                <BillBreakdown items={item.components ?? []} />
              </div>
            ))}
            <div className="flex justify-between border-t border-divider pt-2 text-base font-bold">
              <span>Total Diterima</span>
              <span className="num">
                <Money amount={snapshot.total} />
              </span>
            </div>
          </div>

          {qrDataUrl ? (
            <div className="flex flex-wrap items-center gap-4 border-t border-divider pt-4">
              <img
                src={qrDataUrl}
                alt={`QR verifikasi ${receipt.number}`}
                className="h-28 w-28 rounded-[8px] border border-divider p-1"
              />
              <div className="space-y-1 text-sm">
                <p className="font-medium text-text">Kode Verifikasi: {receipt.public_code}</p>
                <Link
                  to="/verifikasi/kuitansi/$code"
                  params={{ code: receipt.public_code }}
                  className="text-action underline"
                >
                  Buka halaman verifikasi publik
                </Link>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Dialog open={voidOpen} onOpenChange={setVoidOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Batalkan Kuitansi {receipt.number}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleVoidSubmit} className="space-y-4">
            <FormField
              label="Alasan pembatalan (wajib)"
              hint="Transaksi kas terkait akan di-void dan tagihan kembali menjadi belum dibayar."
              required
            >
              <Input
                value={voidReason}
                onChange={(e) => setVoidReason(e.target.value)}
                required
              />
            </FormField>
            <Button type="submit" variant="destructive" size="lg" className="w-full" loading={voiding}>
              Konfirmasi Batalkan Kuitansi
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
