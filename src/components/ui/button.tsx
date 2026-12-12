import { Slot } from '@radix-ui/react-slot';
import { buttonVariants as heroButtonVariants } from '@heroui/styles';
import type { ButtonHTMLAttributes, Ref } from 'react';
import { Loader2 } from '@/components/icons';
import { cn } from '@/lib/utils';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'accent';
export type ButtonSize = 'sm' | 'md' | 'lg';

const HERO_VARIANT = {
  primary: 'primary',
  secondary: 'secondary',
  outline: 'outline',
  ghost: 'ghost',
  destructive: 'danger',
  accent: 'primary',
} as const;

/** HeroUI button classes (docs: @heroui/styles), usable on buttons and on link elements. */
export function buttonVariants({
  variant = 'primary',
  size = 'md',
}: { variant?: ButtonVariant | null; size?: ButtonSize | null } = {}): string {
  const resolvedVariant = variant ?? 'primary';
  return cn(
    heroButtonVariants({ variant: HERO_VARIANT[resolvedVariant], size: size ?? 'md' }),
    resolvedVariant === 'accent' && 'button--accent',
  );
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant | null;
  size?: ButtonSize | null;
  asChild?: boolean;
  loading?: boolean;
  loadingText?: string;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * SatuPagar button. It is a native element styled with HeroUI's button classes, so every
 * HTML attribute (aria-*, title, form, handlers) behaves exactly as on a plain button, and
 * `asChild` lets routing links share the same look.
 */
export function Button({
  className,
  variant = 'primary',
  size = 'md',
  asChild = false,
  loading = false,
  loadingText,
  disabled,
  children,
  type = 'button',
  ...props
}: ButtonProps) {
  const classes = cn(buttonVariants({ variant, size }), className);

  if (asChild) {
    return (
      <Slot className={classes} {...props}>
        {children}
      </Slot>
    );
  }

  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={classes}
      {...props}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
      <span>{loading && loadingText ? loadingText : children}</span>
    </button>
  );
}
