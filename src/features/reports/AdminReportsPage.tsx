import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FilterBar } from '@/components/dashboard/FilterBar';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { FormField } from '@/components/ui/form-field';
import { useAuth } from '@/features/auth/useAuth';
import { hasAnyRole } from '@/lib/permissions';
import { listReportRts, reportCategories, reportStatuses } from './api';
import { ReportList } from './ReportListPage';

export const reportSelectClass = 'sp-field';

export function AdminReportsPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const allowed = hasAnyRole(claims, [
    'super_admin',
    'ketua_rw',
    'ketua_rt',
    'sekretaris',
    'koordinator_security',
  ]);
  const rts = useQuery({
    queryKey: ['report-rts', estateId],
    queryFn: () => listReportRts(estateId),
    enabled: Boolean(estateId && allowed),
  });
  const [rt, setRt] = useState('');
  const [category, setCategory] = useState<(typeof reportCategories)[number]>();
  const [status, setStatus] = useState<(typeof reportStatuses)[number]>();

  return (
    <div className="space-y-5">
      <PageHeader title={t('reports.admin_title')} subtitle={t('reports.admin_subtitle')} />
      {allowed ? (
        <>
          <FilterBar label={t('reports.admin_title')}>
            <FormField label={t('reports.filter_rt')}>
              <select
                className={reportSelectClass}
                value={rt}
                onChange={(event) => setRt(event.target.value)}
              >
                <option value="">{t('reports.all_rts')}</option>
                {rts.data?.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label={t('reports.category')}>
              <select
                className={reportSelectClass}
                value={category ?? ''}
                onChange={(event) =>
                  setCategory(reportCategories.find((value) => value === event.target.value))
                }
              >
                <option value="">{t('reports.all_categories')}</option>
                {reportCategories.map((value) => (
                  <option key={value} value={value}>
                    {t(`reports.categories.${value}`)}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label={t('reports.status')}>
              <select
                className={reportSelectClass}
                value={status ?? ''}
                onChange={(event) =>
                  setStatus(reportStatuses.find((value) => value === event.target.value))
                }
              >
                <option value="">{t('reports.all_statuses')}</option>
                {reportStatuses.map((value) => (
                  <option key={value} value={value}>
                    {t(`status.report.${value}`)}
                  </option>
                ))}
              </select>
            </FormField>
          </FilterBar>
          {rts.error && <Alert variant="warning">{t('reports.rt_unavailable')}</Alert>}
          <ReportList
            scope="staff"
            filters={{ p_rt_id: rt || undefined, p_category: category, p_status: status }}
          />
        </>
      ) : (
        <Alert variant="warning">{t('errors.forbidden')}</Alert>
      )}
    </div>
  );
}
