import { useQuery } from '@tanstack/react-query';
import type { PageDeny } from '@/components/layout/navigation';
import { fetchPageAccessOverrides, OVERRIDES_STALE_MS, pageAccessKey } from './api';

const NO_DENIES: readonly PageDeny[] = [];

/**
 * The estate's page denies for the menu. While loading, after an error, or without access it
 * returns no denies, so the menu falls back to the defaults and never hides more than it should.
 */
export function usePageAccessDenies(estateId: string, enabled: boolean): readonly PageDeny[] {
  const query = useQuery({
    queryKey: pageAccessKey(estateId),
    queryFn: fetchPageAccessOverrides,
    enabled: enabled && Boolean(estateId),
    staleTime: OVERRIDES_STALE_MS,
  });
  return (enabled && query.data) || NO_DENIES;
}

/**
 * Reads the denies the admin shell and route guard already cached, without fetching. For screens
 * that only need to decide between a link and plain text for a page the role may not open.
 */
export function useCachedPageAccessDenies(estateId: string): readonly PageDeny[] {
  const query = useQuery({
    queryKey: pageAccessKey(estateId),
    queryFn: fetchPageAccessOverrides,
    enabled: false,
  });
  return query.data ?? NO_DENIES;
}
