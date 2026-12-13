import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, buttonVariants } from '@/components/ui/button';
import { configuredBaseDomain, currentLocationParts, platformOrigin } from '@/lib/tenant';
import { TenantScreen } from './TenantScreen';
import { useTenant } from './TenantProvider';

/**
 * Renders the app, except when the host names an estate that does not exist, is switched off, or cannot be
 * looked up. With no tenant (platform host, localhost without `?estate=`) it is a pass-through.
 */
export function TenantGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const tenant = useTenant();

  switch (tenant.status) {
    case 'none':
    case 'found':
      return <>{children}</>;
    case 'loading':
      return (
        <TenantScreen title={t('tenant.loading')} withSkipLink>
          <p role="status" className="text-text-muted">
            {t('common.loading')}
          </p>
        </TenantScreen>
      );
    case 'not_found':
      return (
        <TenantScreen title={t('tenant.not_found_title')} withSkipLink>
          <p className="text-base text-text-muted">{t('tenant.not_found_body')}</p>
          <a
            href={platformOrigin(currentLocationParts(), configuredBaseDomain())}
            className={buttonVariants({ variant: 'primary' })}
          >
            {t('tenant.not_found_action')}
          </a>
        </TenantScreen>
      );
    case 'inactive':
      return (
        <TenantScreen title={t('tenant.inactive_title')} withSkipLink>
          <p className="text-base text-text-muted">
            {t('tenant.inactive_body', { name: tenant.name })}
          </p>
        </TenantScreen>
      );
    case 'error':
      return (
        <TenantScreen title={t('tenant.error_title')} withSkipLink>
          <p className="text-base text-text-muted">{t('tenant.error_body')}</p>
          <Button onClick={tenant.retry}>{t('common.retry')}</Button>
        </TenantScreen>
      );
  }
}
