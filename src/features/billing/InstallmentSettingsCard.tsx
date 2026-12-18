import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { MoneyInput } from '@/components/ui/money-input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { getFinanceSettings, updateFinanceSettings } from '@/features/finance/api';
import { toAppError } from '@/lib/errors';

const COUNTS = Array.from({ length: 11 }, (_, i) => i + 2);

/** Whether residents may pay IPL in installments, the smallest installment and the most parts. */
export function InstallmentSettingsCard() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({ queryKey: ['finance', 'settings'], queryFn: getFinanceSettings });
  const [enabledDraft, setEnabledDraft] = useState<boolean | null>(null);
  const [minDraft, setMinDraft] = useState<number | null | undefined>(undefined);
  const [maxDraft, setMaxDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const settings = settingsQuery.data;
  const enabled = enabledDraft ?? settings?.installments_enabled ?? false;
  const min = minDraft === undefined ? (settings?.installment_min_amount ?? 10000) : minDraft;
  const max = maxDraft ?? String(settings?.installment_max_count ?? 12);

  async function handleSave() {
    if (min === null) return;
    setSaving(true);
    try {
      await updateFinanceSettings({
        installments_enabled: enabled,
        installment_min_amount: min,
        installment_max_count: Number(max),
      });
      toast.success(t('installments.admin.settingsSaved'));
      await queryClient.invalidateQueries({ queryKey: ['finance', 'settings'] });
      setEnabledDraft(null);
      setMinDraft(undefined);
      setMaxDraft(null);
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  if (settingsQuery.isLoading) return <Skeleton className="h-28 w-full" />;

  return (
    <section className="space-y-3 rounded-xl border border-divider p-4" aria-labelledby="installment-settings-title">
      <h3 id="installment-settings-title" className="text-base font-semibold text-text">
        {t('installments.admin.settingsTitle')}
      </h3>
      <div className="flex items-center justify-between gap-4">
        <label htmlFor="installments-enabled" className="text-base text-text">
          {t('installments.admin.settingsEnabled')}
        </label>
        <Switch
          id="installments-enabled"
          aria-label={t('installments.admin.settingsEnabled')}
          checked={enabled}
          disabled={saving}
          onCheckedChange={setEnabledDraft}
        />
      </div>
      <FormField label={t('installments.admin.settingsMin')}>
        <MoneyInput value={min} onValueChange={setMinDraft} disabled={saving || !enabled} />
      </FormField>
      <FormField label={t('installments.admin.settingsMax')}>
        <select
          className="sp-field min-h-[44px]"
          value={max}
          disabled={saving || !enabled}
          onChange={(e) => setMaxDraft(e.target.value)}
        >
          {COUNTS.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </FormField>
      <p className="text-sm text-text-muted">{t('installments.admin.settingsHint')}</p>
      <Button type="button" size="sm" loading={saving} disabled={min === null} onClick={() => void handleSave()}>
        {t('installments.admin.settingsSave')}
      </Button>
    </section>
  );
}
