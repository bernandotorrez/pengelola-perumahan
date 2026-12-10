import type { InputHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'focus-ring flex min-h-[44px] w-full rounded-[10px] border border-border-control bg-surface px-3 py-2 text-base text-text placeholder:text-text-subtle disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-danger-solid',
        className,
      )}
      {...props}
    />
  );
}
