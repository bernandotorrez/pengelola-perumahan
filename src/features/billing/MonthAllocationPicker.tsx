import { Plus, X } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { MoneyInput } from '@/components/ui/money-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatRupiah } from '@/lib/format';
import type { OpenBillOption } from './api';
import { validateAllocationRows, type AllocationRow } from './installments';

function billLabel(bill: OpenBillOption): string {
  return bill.description || (bill.period ? `IPL ${bill.period.slice(0, 7)}` : 'Tagihan');
}

interface Props {
  rows: AllocationRow[];
  bills: OpenBillOption[];
  paymentAmount: number;
  onChange: (rows: AllocationRow[]) => void;
}

/**
 * The treasurer decides which months a payment covers and how much goes to each (a resident may have paid for
 * a different month, or in parts). The server checks the same rules again.
 */
export function MonthAllocationPicker({ rows, bills, paymentAmount, onChange }: Props) {
  const { t } = useTranslation();
  const options = bills.map((b) => ({ id: b.id, remaining: b.amount - b.paid_amount }));
  const problem = validateAllocationRows(rows, options, paymentAmount);
  const taken = new Set(rows.map((r) => r.billId));

  function update(index: number, patch: Partial<AllocationRow>) {
    onChange(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function addRow() {
    const next = bills.find((b) => !taken.has(b.id));
    if (!next) return;
    onChange([...rows, { billId: next.id, amount: next.amount - next.paid_amount }]);
  }

  return (
    <div className="space-y-3" role="group" aria-label={t('installments.admin.allocationTitle')}>
      {rows.map((row, index) => {
        const bill = bills.find((b) => b.id === row.billId);
        const remaining = bill ? bill.amount - bill.paid_amount : 0;
        const after = row.amount !== null ? remaining - row.amount : null;
        return (
          <div key={index} className="grid gap-2 rounded-xl border border-divider p-3 sm:grid-cols-[1fr_1fr_auto]">
            <FormField label={t('installments.admin.month')}>
              <Select value={row.billId} onValueChange={(next) => update(index, { billId: next })}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {bills.map((b) => (
                    <SelectItem
                      key={b.id}
                      value={b.id}
                      disabled={taken.has(b.id) && b.id !== row.billId}
                    >
                      {t('installments.admin.remainingOption', {
                        label: billLabel(b),
                        remaining: formatRupiah(b.amount - b.paid_amount),
                      })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label={t('installments.admin.amount')}>
              <MoneyInput
                value={row.amount}
                onValueChange={(next) => update(index, { amount: next })}
                aria-label={`${t('installments.admin.amount')} ${bill ? billLabel(bill) : ''}`.trim()}
              />
            </FormField>
            <div className="flex items-end">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={t('installments.admin.removeRow')}
                disabled={rows.length === 1}
                onClick={() => onChange(rows.filter((_, i) => i !== index))}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
            {after !== null && bill ? (
              <p className="num text-sm text-text-muted sm:col-span-3">
                {after === 0
                  ? t('installments.admin.settledAfter')
                  : after > 0
                    ? t('installments.admin.afterApproval', { amount: formatRupiah(after) })
                    : null}
              </p>
            ) : null}
          </div>
        );
      })}
      {taken.size < bills.length ? (
        <Button type="button" size="sm" variant="outline" onClick={addRow}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>{t('installments.admin.addMonth')}</span>
        </Button>
      ) : null}
      {problem ? (
        <p role="alert" className="text-sm font-medium text-danger-text">
          {t(`installments.admin.problems.${problem}`)}
        </p>
      ) : null}
    </div>
  );
}
