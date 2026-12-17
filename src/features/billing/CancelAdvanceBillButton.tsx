import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { toAppError } from '@/lib/errors';
import { cancelAdvanceBill, type BillRow } from './api';

/**
 * "Hapus" for a bill the resident added with "Bayar di muka" and has not paid. The bill is cancelled (kept with a
 * reason), not deleted, and the month can be added again. Nothing is shown for any other bill.
 */
export function CancelAdvanceBillButton({ bill }: { bill: Pick<BillRow, 'id' | 'description' | 'status' | 'is_advance'> }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!bill.is_advance || bill.status !== 'unpaid') return null;
  const label = bill.description ?? 'tagihan di muka';

  async function handleConfirm() {
    setBusy(true);
    try {
      await cancelAdvanceBill(bill.id);
      toast.success('Tagihan dihapus.');
      setOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['billing'] });
      await queryClient.invalidateQueries({ queryKey: ['home'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        aria-label={`Hapus tagihan ${label}`}
        onClick={() => setOpen(true)}
      >
        Hapus
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
        title="Hapus tagihan ini?"
        description={`${label} dihapus dari daftar tagihan Anda. Tagihan di muka bisa ditambahkan lagi kapan saja.`}
        confirmLabel="Hapus"
        variant="destructive"
        loading={busy}
        onConfirm={() => void handleConfirm()}
      />
    </>
  );
}
