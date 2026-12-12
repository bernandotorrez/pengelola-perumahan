import { Input as HeroInput } from '@heroui/react';
import type { InputHTMLAttributes, Ref } from 'react';
import { cn } from '@/lib/utils';

export function Input({
  className,
  ref,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> }) {
  return <HeroInput ref={ref} className={cn('sp-field min-h-[44px] w-full', className)} {...props} />;
}
