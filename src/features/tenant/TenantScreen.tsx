import type { ReactNode } from 'react';
import { Logo } from '@/components/brand/Logo';
import { PageHeader } from '@/components/layout/PageHeader';
import { SkipLink } from '@/components/layout/SkipLink';

/**
 * Minimal branded page for states where the normal app must not render: estate not found, inactive, or the
 * account belongs to another estate. It has to work outside the router, so it only uses plain markup.
 */
export function TenantScreen({
  title,
  children,
  withSkipLink = false,
}: {
  title: string;
  children?: ReactNode;
  /** The root layout already renders a skip link; the screens shown before the router do not. */
  withSkipLink?: boolean;
}) {
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      {withSkipLink ? <SkipLink /> : null}
      <header className="px-4 py-5 sm:px-8">
        <Logo />
      </header>
      <main
        id="main"
        className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center px-4 pb-16 sm:px-6"
      >
        <PageHeader title={title} />
        <div className="space-y-5">{children}</div>
      </main>
    </div>
  );
}
