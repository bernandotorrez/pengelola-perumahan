import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button, buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/features/auth/useAuth';
import {
  classifyHost,
  configuredBaseDomain,
  currentLocationParts,
  estateUrl,
  type LocationParts,
} from '@/lib/tenant';
import { platformAdminQuery } from '@/features/platform/session';
import { getMyEstateSlug } from './api';
import { useTenant } from './TenantProvider';
import { TenantScreen } from './TenantScreen';

const FIVE_MINUTES = 5 * 60_000;

/**
 * Sessions are per origin, so an account only works on its own estate's address. When the signed-in account
 * belongs to another estate (or sits on the platform host with an estate), the page is replaced by a notice that
 * points to the right address. Platform admins and dev hosts (localhost, IPs without a tenant) are never touched.
 * Only the user's own slug is ever shown, never another estate's name.
 */
export function EstateMismatchGate({
  children,
  location,
  baseDomain,
}: {
  children: ReactNode;
  /** Test seam; defaults to window.location. */
  location?: LocationParts & { pathname?: string };
  baseDomain?: string;
}) {
  const { t } = useTranslation();
  const tenant = useTenant();
  const { session, signOut } = useAuth();
  const userId = session?.user.id ?? null;
  const here = location ?? { ...currentLocationParts(), pathname: window.location.pathname };
  const base = baseDomain ?? configuredBaseDomain();
  const host = classifyHost(here.hostname, base);

  const onTenant = tenant.status === 'found';
  const onPlatformHost = tenant.status === 'none' && host.kind === 'platform';

  const mySlug = useQuery({
    queryKey: ['tenant', 'my-estate-slug', userId],
    enabled: userId !== null && (onTenant || onPlatformHost),
    staleTime: FIVE_MINUTES,
    queryFn: getMyEstateSlug,
  });

  const ownSlug = mySlug.data ?? null;
  const mismatch = ownSlug !== null && (onPlatformHost || (onTenant && ownSlug !== tenant.slug));

  const platformAdmin = useQuery({
    ...platformAdminQuery(userId ?? ''),
    enabled: mismatch && userId !== null,
  });

  const settled = platformAdmin.isSuccess || platformAdmin.isError;
  if (!mismatch || !ownSlug || !settled || platformAdmin.data === true) return <>{children}</>;

  const target = estateUrl(ownSlug, here, { baseDomain: base, path: here.pathname ?? '/' });

  return (
    <TenantScreen title={t('tenant.mismatch_title', { slug: ownSlug })}>
      <Alert variant="info">{t('tenant.mismatch_body')}</Alert>
      <div className="flex flex-col gap-3 sm:flex-row">
        <a href={target} className={buttonVariants({ variant: 'primary' })}>
          {t('tenant.mismatch_open')}
        </a>
        <Button variant="outline" onClick={() => void signOut()}>
          {t('tenant.mismatch_sign_out')}
        </Button>
      </div>
    </TenantScreen>
  );
}
