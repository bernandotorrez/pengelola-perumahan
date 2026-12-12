import { createFileRoute, Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { AdminAssetsPage } from '@/features/assets/AdminAssetsPage';
import { AssetLoanQueue } from '@/features/assets/AssetLoanQueue';

export const Route = createFileRoute('/_admin/admin/aset')({
  validateSearch: (search: Record<string, unknown>): { tab?: 'pinjaman' } => (
    search.tab === 'pinjaman' ? { tab: 'pinjaman' } : {}
  ),
  component: AdminAssetRoute,
});

function AdminAssetRoute() {
  const { t } = useTranslation();
  const { tab } = Route.useSearch();
  if (tab !== 'pinjaman') return <AdminAssetsPage />;

  return (
    <div className="space-y-4">
      <PageHeader title={t('assets.loan_queue')} actions={
        <Button asChild variant="outline"><Link to="/admin/aset">{t('assets.admin')}</Link></Button>
      } />
      <AssetLoanQueue mode="admin" />
    </div>
  );
}
