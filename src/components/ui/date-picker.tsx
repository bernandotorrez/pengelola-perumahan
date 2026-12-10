import { useState, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export interface DatePickerProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange'> {
  /** ISO date string YYYY-MM-DD */
  value: string;
  onValueChange: (isoDate: string) => void;
}

function isoToDisplay(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return '';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function displayToIso(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  if (!m) return null;
  const day = Number.parseInt(m[1] ?? '', 10);
  const month = Number.parseInt(m[2] ?? '', 10);
  const year = Number.parseInt(m[3] ?? '', 10);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export function DatePicker({ value, onValueChange, className, id, ...props }: DatePickerProps) {
  const [textDraft, setTextDraft] = useState<string | null>(null);

  return (
    <div className={cn('flex items-center gap-2', className)}>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        placeholder="dd/mm/yyyy"
        aria-label={props['aria-label'] ?? 'Tanggal (dd/mm/yyyy)'}
        value={textDraft ?? isoToDisplay(value)}
        onChange={(e) => {
          const next = e.target.value;
          setTextDraft(next);
          const iso = displayToIso(next);
          if (iso) {
            onValueChange(iso);
          } else if (next.trim() === '') {
            onValueChange('');
          }
        }}
        onBlur={() => setTextDraft(null)}
        className="num focus-ring flex min-h-[44px] w-full rounded-[10px] border border-border-control bg-surface px-3 py-2 text-base text-text placeholder:text-text-subtle aria-[invalid=true]:border-danger-solid"
        {...props}
      />
      <input
        type="date"
        aria-label="Pilih dari kalender"
        value={value}
        onChange={(e) => {
          setTextDraft(null);
          onValueChange(e.target.value);
        }}
        className="focus-ring min-h-[44px] rounded-[10px] border border-border-control bg-surface px-2 py-2 text-sm text-text"
      />
    </div>
  );
}
