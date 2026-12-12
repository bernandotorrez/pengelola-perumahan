import { TextArea as HeroTextArea } from '@heroui/react';
import type { Ref, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export function Textarea({
  className,
  ref,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  return (
    <HeroTextArea ref={ref} className={cn('sp-field min-h-[96px] w-full', className)} {...props} />
  );
}
