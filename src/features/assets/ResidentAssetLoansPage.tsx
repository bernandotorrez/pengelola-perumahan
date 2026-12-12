import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/features/auth/useAuth';
import { listAssets } from './api';
import { AssetLoanQueue } from './AssetLoanQueue';

export function ResidentAssetLoansPage() {
  const { t } = useTranslation();
  const { claims, session, nextAal } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const viewerId = session?.user.id;
  const assets = useQuery({
    queryKey: ['assets', estateId, 'assigned-check', viewerId, claims?.claims_version],
    queryFn: () => listAssets(estateId, false),
    enabled: Boolean(estateId && viewerId),
  });
  const assigned = assets.data?.some((asset) => asset.pic_user_id === viewerId);

  return (
    <div className="space-y-5">
      <PageHeader title={t('assets.my_loans')} backTo="/aset" />
      <AssetLoanQueue mode="borrower" />
      {assigned && (claims?.aal === 'aal2' ? (
        <AssetLoanQueue mode="assigned" showHeading />
      ) : (
        <Alert variant="info" title={t('assets.assigned_loans')} action={
          <Button asChild>
            <Link to={nextAal === 'aal2' ? '/mfa-verifikasi' : '/akun/keamanan/mfa'}
              search={{ redirect: '/aset/pinjaman' }}>
              {t('assets.pic_mfa')}
            </Link>
          </Button>
        }>{t('assets.pic_mfa_hint')}</Alert>
      ))}
    </div>
  );
}
