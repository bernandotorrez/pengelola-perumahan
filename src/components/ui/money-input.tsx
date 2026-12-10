import { useState, type InputHTMLAttributes } from 'react';
import { formatRupiahInput, parseRupiahInput } from '@/lib/money';
import { cn } from '@/lib/utils';

export interface MoneyInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode'> {
  value: number | null;
  onValueChange: (value: number | null) => void;
}

export function MoneyInput({ value, onValueChange, className, onBlur, ...props }: MoneyInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const displayValue = draft ?? formatRupiahInput(value);

  return (
    <div className="relative flex items-center">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-3 text-base font-semibold text-text-muted"
      >
        Rp
      </span>
      <input
        type="text"
        inputMode="numeric"
        value={displayValue}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          onValueChange(parseRupiahInput(raw));
        }}
        onBlur={(e) => {
          setDraft(null);
          onBlur?.(e);
        }}
        className={cn(
          'num focus-ring flex min-h-[44px] w-full rounded-[10px] border border-border-control bg-surface py-2 pr-3 pl-10 text-base text-text placeholder:text-text-subtle disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-danger-solid',
          className,
        )}
        {...props}
      />
    </div>
  );
}
