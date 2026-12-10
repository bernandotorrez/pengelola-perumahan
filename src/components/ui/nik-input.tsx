import { Eye, EyeOff } from 'lucide-react';
import { useState, type InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export interface NIKInputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode'> {
  value: string;
  onValueChange: (digits: string) => void;
}

export function NIKInput({ value, onValueChange, className, ...props }: NIKInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative flex items-center">
      <input
        type={visible ? 'text' : 'password'}
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        maxLength={16}
        value={value}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '').slice(0, 16);
          onValueChange(digits);
        }}
        className={cn(
          'num focus-ring flex min-h-[44px] w-full rounded-[10px] border border-border-control bg-surface py-2 pr-12 pl-3 text-base tracking-wider text-text placeholder:text-text-subtle disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-danger-solid',
          className,
        )}
        {...props}
      />
      <button
        type="button"
        aria-label={visible ? 'Sembunyikan digit NIK/KK' : 'Tampilkan digit NIK/KK'}
        aria-pressed={visible}
        onClick={() => setVisible((v) => !v)}
        className="focus-ring absolute right-1 inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-[8px] text-text-muted hover:bg-surface-subtle hover:text-text"
      >
        {visible ? (
          <EyeOff className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Eye className="h-4 w-4" aria-hidden="true" />
        )}
      </button>
    </div>
  );
}
