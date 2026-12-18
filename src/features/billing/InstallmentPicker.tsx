import { useTranslation } from 'react-i18next';
import { FormField } from '@/components/ui/form-field';
import { Label } from '@/components/ui/label';
import { MoneyInput } from '@/components/ui/money-input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { formatRupiah } from '@/lib/format';
import {
  checkInstallmentAmount,
  fixedPartAmount,
  quickAmounts,
  type InstallmentMode,
  type InstallmentSettings,
} from './installments';

export interface InstallmentChoice {
  mode: InstallmentMode;
  /** Amount typed for the flexible mode. */
  amount: number | null;
  /** Number of parts for the fixed mode. */
  count: number;
}

export const FULL_PAYMENT: InstallmentChoice = { mode: 'full', amount: null, count: 4 };

/** The amount of this payment for the chosen mode, or null while it is not valid. */
export function chosenAmount(
  choice: InstallmentChoice,
  remaining: number,
  settings: InstallmentSettings,
): number | null {
  if (choice.mode === 'full') return remaining;
  const amount =
    choice.mode === 'fixed'
      ? fixedPartAmount(remaining, choice.count, settings.minAmount)
      : choice.amount;
  return checkInstallmentAmount(amount, remaining, settings.minAmount) === 'ok' ? amount : null;
}

interface Props {
  remaining: number;
  settings: InstallmentSettings;
  value: InstallmentChoice;
  onChange: (next: InstallmentChoice) => void;
}

/** How a resident pays one bill: in full, any amount at a time, or split into N equal parts. */
export function InstallmentPicker({ remaining, settings, value, onChange }: Props) {
  const { t } = useTranslation();
  if (!settings.enabled) return null;

  const counts = Array.from({ length: Math.max(settings.maxCount - 1, 1) }, (_, i) => i + 2);
  const quick = quickAmounts(remaining, settings.minAmount);
  const amount = chosenAmount(value, remaining, settings);
  const check =
    value.mode === 'flexible'
      ? checkInstallmentAmount(value.amount, remaining, settings.minAmount)
      : 'ok';
  const errorText =
    check === 'invalid'
      ? t('installments.errors.invalid')
      : check === 'above_remaining'
        ? t('installments.errors.aboveRemaining', { amount: formatRupiah(remaining) })
        : check === 'below_minimum'
          ? t('installments.errors.belowMinimum', { amount: formatRupiah(settings.minAmount) })
          : null;

  const modes: Array<{ mode: InstallmentMode; hint: string }> = [
    { mode: 'full', hint: t('installments.fullHint') },
    { mode: 'flexible', hint: t('installments.flexibleHint') },
    { mode: 'fixed', hint: t('installments.fixedHint') },
  ];

  return (
    <fieldset className="space-y-3 rounded-[12px] border border-divider bg-surface p-4">
      <legend className="px-1 text-sm font-semibold text-text">{t('installments.modeLegend')}</legend>
      <RadioGroup
        value={value.mode}
        onValueChange={(next) => onChange({ ...value, mode: next as InstallmentMode })}
        aria-label={t('installments.modeLegend')}
      >
        {modes.map(({ mode, hint }) => (
          <div key={mode} className="flex min-h-[44px] items-start gap-3">
            <RadioGroupItem value={mode} id={`installment-mode-${mode}`} className="mt-1" />
            <Label htmlFor={`installment-mode-${mode}`} className="cursor-pointer">
              <span className="block font-semibold text-text">{t(`installments.${mode}`)}</span>
              <span className="block text-sm font-normal text-text-muted">{hint}</span>
            </Label>
          </div>
        ))}
      </RadioGroup>

      {value.mode === 'flexible' ? (
        <div className="space-y-2">
          <FormField label={t('installments.amountLabel')} required error={errorText ?? undefined}>
            <MoneyInput
              value={value.amount}
              onValueChange={(next) => onChange({ ...value, amount: next })}
            />
          </FormField>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onChange({ ...value, amount: quick.full })}
            >
              {t('installments.quickFull')}
            </Button>
            {quick.half !== null ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onChange({ ...value, amount: quick.half })}
              >
                {t('installments.quickHalf')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}

      {value.mode === 'fixed' ? (
        <div className="space-y-2">
          <FormField label={t('installments.countLabel')} required>
            <Select
              value={String(value.count)}
              onValueChange={(next) => onChange({ ...value, count: Number(next) })}
            >
              <SelectTrigger className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {counts.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {t('installments.countOption', { count: n })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <p className="num text-sm text-text-muted">
            {t('installments.partAmount', {
              amount: formatRupiah(fixedPartAmount(remaining, value.count, settings.minAmount)),
            })}
          </p>
        </div>
      ) : null}

      {value.mode !== 'full' && amount !== null ? (
        <p className="num text-sm font-medium text-text" aria-live="polite">
          {amount === remaining
            ? t('installments.settled')
            : t('installments.remainingAfter', { amount: formatRupiah(remaining - amount) })}
        </p>
      ) : null}
    </fieldset>
  );
}
