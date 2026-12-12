import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import { Check } from '@/components/icons';
import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/utils';

export function Checkbox({
  className,
  ...props
}: ComponentPropsWithoutRef<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      className={cn(
        'sp-focus peer flex size-6 shrink-0 items-center justify-center rounded-md border-2 border-border-control bg-surface text-on-action transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-action data-[state=checked]:bg-action',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator className="flex items-center justify-center">
        <Check className="size-4" aria-hidden="true" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}
