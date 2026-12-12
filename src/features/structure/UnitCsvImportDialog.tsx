import { Upload } from '@/components/icons';
import { useState } from 'react';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { toAppError } from '@/lib/errors';
import { useTranslation } from 'react-i18next';
import { bulkImportUnits } from './api';
import { parseUnitsCsv, type CsvParseResult } from './csvImport';

export function UnitCsvImportDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => void;
}) {
  const { t } = useTranslation();
  const [parsed, setParsed] = useState<CsvParseResult | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setParsed(parseUnitsCsv(text));
  }

  async function handleImport() {
    if (!parsed || parsed.rows.length === 0) return;
    setSubmitting(true);
    try {
      const res = await bulkImportUnits(parsed.rows);
      toast.success(
        `Berhasil mengimpor ${res.units_upserted} rumah (${res.rts_created} RT baru, ${res.blocks_created} blok baru).`,
      );
      setParsed(null);
      onOpenChange(false);
      onImported();
    } catch (err: unknown) {
      const appErr = toAppError(err);
      toast.error(t(appErr.messageKey, t('errors.unknown')));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Impor Rumah dari CSV</DialogTitle>
          <DialogDescription>
            Format header wajib: <code>rt_number,block_code,unit_number</code> (opsional:{' '}
            <code>occupancy_status,billing_party,is_billable</code>).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <label className="block space-y-2">
            <span className="text-sm font-medium text-text">Pilih file CSV</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="block w-full rounded-xl border border-border-control bg-surface p-2 text-sm text-text"
            />
          </label>

          {parsed?.errors.length ? (
            <Alert variant="danger" title={`${parsed.errors.length} baris tidak valid`}>
              <ul className="list-disc pl-4 text-xs">
                {parsed.errors.slice(0, 5).map((err) => (
                  <li key={err.line}>{err.message}</li>
                ))}
              </ul>
            </Alert>
          ) : null}

          {parsed && parsed.rows.length > 0 ? (
            <Alert variant="info" title={`Siap mengimpor ${parsed.rows.length} rumah`}>
              <p className="text-xs">
                Contoh: {parsed.rows.slice(0, 3).map((r) => `${r.block_code}-${r.unit_number}`).join(', ')}
              </p>
            </Alert>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              disabled={!parsed || parsed.rows.length === 0 || parsed.errors.length > 0}
              loading={submitting}
              onClick={handleImport}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Impor {parsed?.rows.length ?? 0} rumah</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
