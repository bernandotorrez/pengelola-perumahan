import { cn } from '@/lib/utils';

/** Polite live region for save results: always mounted so screen readers announce text changes. */
export function StatusMessage({ message, className }: { message: string; className?: string }) {
  return (
    <p
      role="status"
      aria-live="polite"
      className={cn(message ? 'text-sm font-medium text-success-text' : 'sr-only', className)}
    >
      {message}
    </p>
  );
}
