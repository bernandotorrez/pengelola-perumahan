import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown } from '@/components/icons';
import { createContext, useContext, type ComponentPropsWithoutRef } from 'react';
import { cn } from '@/lib/utils';

interface SelectFieldProps {
  id?: string;
  'aria-invalid'?: boolean | 'true' | 'false';
  'aria-describedby'?: string;
}

const SelectFieldContext = createContext<SelectFieldProps>({});

/**
 * Radix Select's root renders no element, so a FormField's id and aria props would be lost.
 * They are passed down to the trigger instead, which keeps the <label for> association working.
 */
export function Select({
  id,
  'aria-invalid': ariaInvalid,
  'aria-describedby': ariaDescribedBy,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitive.Root> & SelectFieldProps) {
  return (
    <SelectFieldContext.Provider
      value={{ id, 'aria-invalid': ariaInvalid, 'aria-describedby': ariaDescribedBy }}
    >
      <SelectPrimitive.Root {...props} />
    </SelectFieldContext.Provider>
  );
}
export const SelectValue = SelectPrimitive.Value;
export const SelectGroup = SelectPrimitive.Group;

export function SelectTrigger({
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger>) {
  const field = useContext(SelectFieldContext);
  return (
    <SelectPrimitive.Trigger
      {...field}
      className={cn('sp-field flex items-center justify-between gap-2 text-left', className)}
      {...props}
    >
      {children}
      <SelectPrimitive.Icon asChild>
        <ChevronDown className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
      </SelectPrimitive.Icon>
    </SelectPrimitive.Trigger>
  );
}

export function SelectContent({
  className,
  children,
  position = 'popper',
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitive.Content>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        position={position}
        className={cn(
          'z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border border-divider bg-surface-raised p-1 text-text shadow-lg',
          className,
        )}
        {...props}
      >
        <SelectPrimitive.Viewport className="p-1">{children}</SelectPrimitive.Viewport>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  );
}

export function SelectItem({
  className,
  children,
  ...props
}: ComponentPropsWithoutRef<typeof SelectPrimitive.Item>) {
  return (
    <SelectPrimitive.Item
      className={cn(
        'sp-focus relative flex min-h-[44px] cursor-pointer items-center rounded-lg py-2 pr-3 pl-9 text-base text-text outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-action-soft data-[highlighted]:text-action-soft-text',
        className,
      )}
      {...props}
    >
      <span className="absolute left-2 flex h-4 w-4 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <Check className="h-4 w-4" aria-hidden="true" />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    </SelectPrimitive.Item>
  );
}
