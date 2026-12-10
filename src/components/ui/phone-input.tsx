import { useState, type InputHTMLAttributes } from 'react';
import { formatPhoneDisplay, normalizePhone } from '@/lib/phone';
import { cn } from '@/lib/utils';

export interface PhoneInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode'> {
  value: string | null;
  onValueChange: (normalized: string | null) => void;
}

export function PhoneInput({ value, onValueChange, className, onBlur, ...props }: PhoneInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const displayValue = draft ?? formatPhoneDisplay(value);

  return (
    <div className="relative flex items-center">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-3 text-sm font-semibold text-text-muted"
      >
        +62
      </span>
      <input
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={displayValue}
        onChange={(e) => {
          const raw = e.target.value;
          setDraft(raw);
          onValueChange(normalizePhone(raw));
        }}
        onBlur={(e) => {
          setDraft(null);
          onBlur?.(e);
        }}
        className={cn(
          'num focus-ring flex min-h-[44px] w-full rounded-[10px] border border-border-control bg-surface py-2 pr-3 pl-12 text-base text-text placeholder:text-text-subtle disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-danger-solid',
          className,
        )}
        {...props}
      />
    </div>
  );
}
