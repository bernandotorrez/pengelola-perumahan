import { queryOptions } from '@tanstack/react-query';
import { getIsPlatformAdmin } from '@/features/tenant/api';

/** Whether the signed-in account is a platform admin (RPC is_platform_admin). Keyed by user so accounts never share it. */
export const platformAdminQuery = (userId: string) =>
  queryOptions({
    queryKey: ['platform', 'is-admin', userId],
    staleTime: 60_000,
    queryFn: getIsPlatformAdmin,
  });
