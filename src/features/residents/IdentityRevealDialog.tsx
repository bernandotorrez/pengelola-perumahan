import { ShieldAlert } from '@/components/icons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export type RevealReasonCode =
  | 'cover_letter'
  | 'data_verification'
  | 'kelurahan_request'
  | 'other';

interface RevealResult {
  ok: boolean;
  value?: string;
  error?: string;
}

export function IdentityRevealDialog({
  open,
  onOpenChange,
  targetType,
  targetId,
  subjectLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetType: 'resident' | 'household';
  targetId: string;
  subjectLabel: string;
}) {
  const { t } = useTranslation();
  const [reasonCode, setReasonCode] = useState<RevealReasonCode>('data_verification');
  const [reasonText, setReasonText] = useState('');
  const [plainValue, setPlainValue] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function resetState() {
    setPlainValue(null);
    setSecondsLeft(0);
    setError(null);
    setReasonText('');
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      resetState();
    }
    onOpenChange(nextOpen);
  }

  useEffect(() => {
    if (!plainValue) {
      return;
    }
    const timer = window.setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          setPlainValue(null);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [plainValue]);

  async function handleReveal(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (reasonCode === 'other' && reasonText.trim().length < 10) {
      setError('Alasan lainnya wajib diisi minimal 10 karakter.');
      return;
    }

    setLoading(true);
    try {
      const rpcName =
        targetType === 'resident' ? 'reveal_resident_identity' : 'reveal_household_kk_number';
      const args =
        targetType === 'resident'
          ? {
              p_resident_id: targetId,
              p_reason_code: reasonCode,
              p_reason_text: reasonText.trim() || undefined,
            }
          : {
              p_household_id: targetId,
              p_reason_code: reasonCode,
              p_reason_text: reasonText.trim() || undefined,
            };

      const { data, error: rpcErr } = await supabase.rpc(rpcName, args as never);
      if (rpcErr) throw rpcErr;

      const res = data as unknown as RevealResult;
      if (!res?.ok || !res.value) {
        setError(t(res?.error ?? 'identity.forbidden', t('errors.unknown')));
        return;
      }

      setPlainValue(res.value);
      setSecondsLeft(60);
    } catch (err: unknown) {
      const appErr = toAppError(err);
      setError(t(appErr.messageKey, t('errors.unknown')));
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Buka {targetType === 'resident' ? 'NIK' : 'No. KK'}</DialogTitle>
          <DialogDescription>
            Setiap pembukaan identitas {subjectLabel} dicatat permanen dalam log audit dan dapat
            dilihat warga terkait.
          </DialogDescription>
        </DialogHeader>

        {error ? (
          <Alert variant="danger" title="Akses ditolak">
            {error}
          </Alert>
        ) : null}

        {plainValue ? (
          <div className="space-y-4 pt-2">
            <Alert variant="warning" title={`Tertutup otomatis dalam ${secondsLeft} detik`}>
              Jangan membagikan atau menyebarkan nomor identitas ini ke pihak tidak berwenang.
            </Alert>
            <div className="rounded-xl border border-divider bg-surface-subtle p-4 text-center">
              <p
                data-testid="revealed-identity-value"
                className="num text-xl font-bold tracking-widest text-text"
              >
                {plainValue}
              </p>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setSecondsLeft(60)}>
                Perpanjang 60 detik
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="flex-1"
                onClick={() => handleOpenChange(false)}
              >
                {t('common.close')}
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleReveal} className="space-y-4 pt-2">
            <Alert variant="info" title="Khusus Ketua RT dengan MFA aktif">
              <span className="inline-flex items-center gap-1.5">
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Pilih alasan pembukaan data identitas.</span>
              </span>
            </Alert>

            <FormField label="Alasan pembukaan" required>
              <Select
                value={reasonCode}
                onValueChange={(v) => setReasonCode(v as RevealReasonCode)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="data_verification">Verifikasi data KK / warga</SelectItem>
                  <SelectItem value="cover_letter">Pembuatan surat pengantar RT</SelectItem>
                  <SelectItem value="kelurahan_request">Permintaan resmi kelurahan/RW</SelectItem>
                  <SelectItem value="other">Lainnya (tulis keterangan)</SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            <FormField
              label="Keterangan tambahan"
              required={reasonCode === 'other'}
              hint={reasonCode === 'other' ? 'Minimal 10 karakter.' : 'Opsional.'}
            >
              <Textarea
                value={reasonText}
                onChange={(e) => setReasonText(e.target.value)}
                rows={2}
                placeholder="Contoh: Verifikasi surat domisili RT 03"
              />
            </FormField>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" loading={loading}>
                Tampilkan 60 detik
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
