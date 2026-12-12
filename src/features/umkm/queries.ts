import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/useAuth';
import { listBusinessProducts, listBusinessUnits } from './api';

export const businessQueryKey = ['umkm'] as const;

export function useBusinessScope() {
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const ownerId = session?.user.id ?? '';
  return {
    estateId,
    ownerId,
    queryKey: [...businessQueryKey, claims?.claims_version, claims?.aal] as const,
  };
}

export function useBusinessProducts(businessId: string) {
  const scope = useBusinessScope();
  return useQuery({
    queryKey: [...scope.queryKey, scope.estateId, scope.ownerId, 'products', businessId],
    enabled: Boolean(scope.estateId && scope.ownerId && businessId),
    queryFn: () => listBusinessProducts(scope.estateId, businessId),
  });
}

export function useBusinessUnits() {
  const { claims } = useAuth();
  const scope = useBusinessScope();
  const unitIds = claims?.occupied_unit_ids ?? [];
  return useQuery({
    queryKey: [...scope.queryKey, scope.estateId, scope.ownerId, 'units', unitIds],
    enabled: Boolean(scope.estateId && scope.ownerId),
    queryFn: () => listBusinessUnits(scope.estateId, unitIds),
  });
}
