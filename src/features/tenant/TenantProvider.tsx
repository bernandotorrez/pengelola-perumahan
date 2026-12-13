import { useQuery } from '@tanstack/react-query';
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { currentTenantSlug } from '@/lib/tenant';
import { getEstatePublic } from './api';

export type TenantState =
  /** Platform host or an unknown host: the app behaves as it always did. */
  | { status: 'none'; slug: null }
  | { status: 'loading'; slug: string }
  | { status: 'found'; slug: string; name: string; city: string | null }
  | { status: 'not_found'; slug: string }
  | { status: 'inactive'; slug: string; name: string }
  /** The lookup itself failed (network): not the same as "no such estate". */
  | { status: 'error'; slug: string; retry: () => void };

const NO_TENANT: TenantState = { status: 'none', slug: null };

const TenantContext = createContext<TenantState>(NO_TENANT);

const TEN_MINUTES = 10 * 60_000;

export function TenantProvider({ children, slug }: { children: ReactNode; slug?: string | null }) {
  // Resolved once per page load: client-side navigation must not change the estate under the user's feet.
  const [resolved] = useState<string | null>(() => (slug === undefined ? currentTenantSlug() : slug));

  const lookup = useQuery({
    queryKey: ['tenant', 'estate-public', resolved],
    enabled: resolved !== null,
    staleTime: TEN_MINUTES,
    gcTime: TEN_MINUTES * 3,
    retry: 1,
    retryDelay: 400,
    queryFn: () => getEstatePublic(resolved ?? ''),
  });

  const { data, isError, isSuccess, refetch } = lookup;
  const state = useMemo<TenantState>(() => {
    if (resolved === null) return NO_TENANT;
    if (isError) return { status: 'error', slug: resolved, retry: () => void refetch() };
    if (!isSuccess) return { status: 'loading', slug: resolved };
    if (data === null) return { status: 'not_found', slug: resolved };
    if (!data.isActive) return { status: 'inactive', slug: resolved, name: data.name };
    return { status: 'found', slug: resolved, name: data.name, city: data.city };
  }, [resolved, data, isError, isSuccess, refetch]);

  return <TenantContext.Provider value={state}>{children}</TenantContext.Provider>;
}

/** The estate this page belongs to. Without a provider (or on the platform host) it is `none`. */
export function useTenant(): TenantState {
  return useContext(TenantContext);
}

/** "Perumahan KIR 2" when the page belongs to an estate, else null. */
export function useTenantName(): string | null {
  const tenant = useTenant();
  return tenant.status === 'found' ? tenant.name : null;
}
