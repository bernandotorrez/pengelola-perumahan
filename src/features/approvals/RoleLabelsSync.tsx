import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { i18n } from '@/app/i18n';
import { useAuth } from '@/features/auth/useAuth';
import { getRoleLabels } from './api';

/**
 * Replaces the app's role names (enums.app_role.*) with the estate's own, so "Ketua Paguyuban" can read, say, "Ketua Umum"
 * on every screen that shows a role. Renders nothing.
 */
export function RoleLabelsSync() {
  const { claims } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const { data } = useQuery({
    queryKey: ['approvals', 'role-labels', estateId],
    queryFn: getRoleLabels,
    enabled: Boolean(estateId),
    staleTime: 5 * 60_000,
  });

  useEffect(() => {
    if (!data) return;
    i18n.addResourceBundle('id', 'translation', { enums: { app_role: data } }, true, true);
  }, [data]);

  return null;
}
