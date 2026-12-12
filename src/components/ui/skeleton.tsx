import { Skeleton as HeroSkeleton } from '@heroui/react';
import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <HeroSkeleton aria-hidden="true" className={cn('rounded-md', className)} {...props} />;
}
