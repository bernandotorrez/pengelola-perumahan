import { useInfiniteQuery } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { Receipt, Wallet } from '@/components/icons';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { formatPeriod } from '@/lib/format';
import { InstallmentProgress } from './InstallmentProgress';
import { listInstallmentOverview, type InstallmentOverviewRow } from './api';

const PAGE = 50;

function partsText(row: InstallmentOverviewRow, t: TFunction): string {
  const mode =
    row.plan_mode === 'fixed'
      ? t('installments.admin.modeFixed', { count: row.plan_count ?? 0 })
      : row.plan_mode === 'flexible'
        ? t('installments.admin.modeFlexible')
        : '';
  const done = t('installments.admin.partsPaid', { count: row.installments_paid });
  const left =
    row.parts_left !== null ? ` · ${t('installments.admin.partsLeft', { count: row.parts_left })}` : '';
  return [mode, `${done}${left}`].filter(Boolean).join(' · ');
}

/** Houses paying IPL in installments: what each has paid, what is left, and the plan they chose. */
export function InstallmentOverviewPage() {
  const { t } = useTranslation();
  const [month, setMonth] = useState('');
  const period = month ? `${month}-01` : undefined;

  const query = useInfiniteQuery({
    queryKey: ['billing', 'installment-overview', period ?? 'all'],
    queryFn: ({ pageParam }) =>
      listInstallmentOverview({ period, cursor: pageParam || undefined, limit: PAGE }),
    initialPageParam: '',
    getNextPageParam: (last) =>
      last.rows.length === PAGE ? last.rows[last.rows.length - 1]?.bill_id : undefined,
  });

  const pages = query.data?.pages ?? [];
  const rows = pages.flatMap((p) => p.rows);
  const first = pages[0];

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('installments.admin.overviewTitle')}
        subtitle={t('installments.admin.overviewSubtitle')}
      />

      <StatGrid className="xl:grid-cols-2">
        <StatCard
          label={t('installments.admin.totalRemaining')}
          value={<Money amount={first?.total_remaining ?? 0} />}
          icon={Wallet}
          tone="warning"
        />
        <StatCard
          label={t('installments.admin.totalBills')}
          value={first?.total_bills ?? 0}
          icon={Receipt}
          tone="info"
        />
      </StatGrid>

      <div className="max-w-xs">
        <FormField label={t('installments.admin.filterMonth')}>
          <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </FormField>
      </div>

      <DataPanel title={t('installments.admin.overviewTitle')} count={first?.total_bills ?? 0} flush>
        {query.isLoading ? (
          <div className="p-4">
            <Skeleton className="h-40 w-full" />
          </div>
        ) : rows.length === 0 ? (
          <div className="p-4">
            <EmptyState
              icon={<Wallet className="size-6" aria-hidden="true" />}
              title={t('installments.admin.empty')}
            />
          </div>
        ) : (
          <ul className="divide-y divide-divider">
            {rows.map((row) => (
              <li key={row.bill_id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5 sm:px-5">
                <div className="min-w-0">
                  <p className="font-semibold text-text">
                    {t('installments.admin.colHouse')} {row.unit_label} · RT {row.rt_number}
                  </p>
                  <p className="text-sm text-text-muted">
                    {t('installments.admin.colMonth')} {row.period ? formatPeriod(row.period) : '-'} ·{' '}
                    {partsText(row, t)}
                  </p>
                  <InstallmentProgress amount={row.amount} paid={row.paid_amount} />
                </div>
                <div className="text-right">
                  <p className="text-sm text-text-muted">{t('installments.admin.colRemaining')}</p>
                  <p className="num text-base font-bold text-text">
                    <Money amount={row.remaining} />
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
        {query.hasNextPage ? (
          <div className="p-4">
            <Button
              type="button"
              variant="outline"
              loading={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              {t('installments.admin.loadMore')}
            </Button>
          </div>
        ) : null}
      </DataPanel>
    </div>
  );
}
