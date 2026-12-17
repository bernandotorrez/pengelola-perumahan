import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import type { IconComponent } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';


/**
 * A big, full-width touch target for the guard post: icon on the left, label next to it. The primary one is the
 * thing most often done (scanning a visitor), the rest are equal siblings.
 */
export function ActionTile({
  to,
  search,
  icon: Icon,
  primary = false,
  children,
}: {
  to: string;
  search?: Record<string, string>;
  icon: IconComponent;
  primary?: boolean;
  children: ReactNode;
}) {
  return (
    <Button
      asChild
      variant={primary ? 'primary' : 'outline'}
      className={cn('min-h-16 w-full justify-start gap-3 px-5 text-base font-semibold', primary && 'text-lg')}
    >
      {/* Every caller passes a real security route; the router's per-route search typing is not needed here. */}
      <Link to={to as never} search={search as never}>
        <Icon className="size-6 shrink-0" aria-hidden="true" />
        <span className="text-left">{children}</span>
      </Link>
    </Button>
  );
}

/** Equal columns that stack on a phone, so tiles never end up with different widths side by side. */
export function ActionGrid({ children }: { children: ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-2">{children}</div>;
}
