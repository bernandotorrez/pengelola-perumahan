import { useQuery } from '@tanstack/react-query';
import { listFacilities } from '@/features/facilities/api';
import { listVendors } from '@/features/vendors/api';
import { useOperationsAccess } from './access';
import { listAssignees } from './api';

/** Facilities, vendors and assignees offered by the ticket and schedule forms. */
export function useTicketOptions(enabled = true) {
  const { estateId, scope } = useOperationsAccess();
  const on = enabled && Boolean(estateId);
  const facilities = useQuery({
    queryKey: ['facilities', estateId, ...scope],
    queryFn: () => listFacilities(estateId),
    enabled: on,
  });
  const vendors = useQuery({
    queryKey: ['vendors', estateId, ...scope],
    queryFn: () => listVendors(estateId),
    enabled: on,
  });
  const assignees = useQuery({
    queryKey: ['maintenance', estateId, 'assignees', ...scope],
    queryFn: listAssignees,
    enabled: on,
  });
  return {
    facilities: facilities.data?.filter((item) => item.is_active) ?? [],
    vendors: vendors.data?.filter((item) => item.status === 'active') ?? [],
    assignees: assignees.data ?? [],
    assigneeNames: new Map(assignees.data?.map((item) => [item.user_id, item.full_name])),
    pending: facilities.isPending || vendors.isPending || assignees.isPending,
    error: facilities.error ?? vendors.error ?? assignees.error,
  };
}
