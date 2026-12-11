import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { useAuth } from '@/features/auth/useAuth';
import { VisitorHistory } from '@/features/visitors/VisitorHistory';
import { VisitorWatchlist } from '@/features/visitors/VisitorWatchlist';
import { hasAnyRole } from '@/lib/permissions';

export const Route = createFileRoute('/_admin/admin/tamu')({
  component: AdminVisitorPage,
});

function AdminVisitorPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const allowed = hasAnyRole(claims, ['koordinator_security', 'super_admin', 'ketua_rw', 'ketua_rt']);
  return (
    <div className="space-y-4">
      <PageHeader title={t('visitor_history.admin')} />
      {allowed ? <><VisitorHistory /><VisitorWatchlist /></> : <Alert variant="warning">{t('errors.forbidden')}</Alert>}
    </div>
  );
}
