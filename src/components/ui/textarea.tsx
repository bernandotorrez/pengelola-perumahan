import type { Ref, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export function Textarea({
  className,
  ref,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  return (
    <textarea
      ref={ref}
      className={cn(
        'focus-ring flex min-h-[96px] w-full rounded-[10px] border border-border-control bg-surface px-3 py-2 text-base text-text placeholder:text-text-subtle disabled:cursor-not-allowed disabled:opacity-50 aria-[invalid=true]:border-danger-solid',
        className,
      )}
      {...props}
    />
  );
}
