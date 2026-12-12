import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Star } from '@/components/icons';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { Alert } from '@/components/ui/alert';
import { useOperationsAccess } from '@/features/maintenance/access';
import { formatDate } from '@/lib/format';
import { toAppError } from '@/lib/errors';
import { listVendorPayments, listVendorRatings, listVendorTickets } from './api';

/** Tickets worked and payments made (cash transactions linked by vendor_id), BR16.4. */
export function VendorHistoryPanel({ vendorId }: { vendorId: string }) {
  const { t } = useTranslation();
  const { estateId, scope } = useOperationsAccess();
  const tickets = useQuery({
    queryKey: ['vendors', estateId, vendorId, 'tickets', ...scope],
    queryFn: () => listVendorTickets(estateId, vendorId),
    enabled: Boolean(estateId),
  });
  const payments = useQuery({
    queryKey: ['vendors', estateId, vendorId, 'payments', ...scope],
    queryFn: () => listVendorPayments(estateId, vendorId),
    enabled: Boolean(estateId),
  });

  return (
    <div className="space-y-5">
      <DataPanel title={t('vendors.history_tickets')} count={tickets.data?.length} flush>
        {tickets.isPending && (
          <p role="status" className="p-4">
            {t('common.loading')}
          </p>
        )}
        {tickets.isError && (
          <Alert variant="danger">{t(toAppError(tickets.error).messageKey)}</Alert>
        )}
        {tickets.isSuccess &&
          (tickets.data.length === 0 ? (
            <p className="p-4 text-text-muted">{t('vendors.history_tickets_empty')}</p>
          ) : (
            <div {...scrollRegionProps('Tabel riwayat vendor')}>
              <table className="sp-table sp-table--stack">
                <thead>
                  <tr>
                    <th scope="col">{t('maintenance.title_label')}</th>
                    <th scope="col">{t('maintenance.facility')}</th>
                    <th scope="col">{t('maintenance.status')}</th>
                    <th scope="col">{t('maintenance.completed_at')}</th>
                    <th scope="col">{t('maintenance.actual_cost')}</th>
                  </tr>
                </thead>
                <tbody>
                  {tickets.data.map((item) => (
                    <tr key={item.id}>
                      <td data-label={t('maintenance.title_label')} className="font-semibold">
                        <Link
                          to="/admin/maintenance/$id"
                          params={{ id: item.id }}
                          className="sp-focus rounded-md text-action underline-offset-2 hover:underline"
                        >
                          {item.title}
                        </Link>
                      </td>
                      <td data-label={t('maintenance.facility')}>{item.facilities?.name ?? '-'}</td>
                      <td data-label={t('maintenance.status')}>
                        <StatusBadge domain="ticket" value={item.status} />
                      </td>
                      <td data-label={t('maintenance.completed_at')}>
                        {item.completed_at ? formatDate(item.completed_at) : '-'}
                      </td>
                      <td data-label={t('maintenance.actual_cost')} className="num">
                        {item.actual_cost != null ? <Money amount={item.actual_cost} /> : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
      </DataPanel>

      <DataPanel title={t('vendors.history_payments')} count={payments.data?.length} flush>
        {payments.isPending && (
          <p role="status" className="p-4">
            {t('common.loading')}
          </p>
        )}
        {payments.isError && (
          <Alert variant="danger">{t(toAppError(payments.error).messageKey)}</Alert>
        )}
        {payments.isSuccess &&
          (payments.data.length === 0 ? (
            <p className="p-4 text-text-muted">{t('vendors.history_payments_empty')}</p>
          ) : (
            <div {...scrollRegionProps('Tabel riwayat vendor')}>
              <table className="sp-table sp-table--stack">
                <thead>
                  <tr>
                    <th scope="col">{t('vendors.payment_date')}</th>
                    <th scope="col">{t('vendors.payment_description')}</th>
                    <th scope="col">{t('vendors.payment_amount')}</th>
                    <th scope="col">{t('vendors.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.data.map((item) => (
                    <tr key={item.id}>
                      <td data-label={t('vendors.payment_date')}>{formatDate(item.trx_date)}</td>
                      <td data-label={t('vendors.payment_description')}>{item.description}</td>
                      <td data-label={t('vendors.payment_amount')} className="num font-semibold">
                        <Money amount={item.amount} />
                      </td>
                      <td data-label={t('vendors.status')}>
                        <StatusBadge domain="cash_tx" value={item.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
      </DataPanel>
    </div>
  );
}

export function VendorRatingsPanel({ vendorId }: { vendorId: string }) {
  const { t } = useTranslation();
  const { estateId, scope } = useOperationsAccess();
  const ratings = useQuery({
    queryKey: ['vendors', estateId, vendorId, 'ratings', ...scope],
    queryFn: () => listVendorRatings(estateId, vendorId),
    enabled: Boolean(estateId),
  });

  return (
    <DataPanel
      title={t('vendors.ratings')}
      description={t('vendors.ratings_hint')}
      count={ratings.data?.length}
    >
      {ratings.isPending && <p role="status">{t('common.loading')}</p>}
      {ratings.isError && <Alert variant="danger">{t(toAppError(ratings.error).messageKey)}</Alert>}
      {ratings.isSuccess &&
        (ratings.data.length === 0 ? (
          <p className="text-text-muted">{t('vendors.ratings_empty')}</p>
        ) : (
          <ul className="divide-y divide-divider">
            {ratings.data.map((item) => (
              <li key={item.id} className="space-y-1 py-3">
                <p className="flex items-center gap-2 font-semibold">
                  <Star className="size-4 text-warning-text" aria-hidden="true" />
                  {t('vendors.rating_value', { count: item.rating })}
                </p>
                {item.maintenance_tickets && (
                  <p className="text-sm text-text-muted">{item.maintenance_tickets.title}</p>
                )}
                {item.comment && <p className="break-words">{item.comment}</p>}
                <p className="text-sm text-text-muted">{formatDate(item.created_at)}</p>
              </li>
            ))}
          </ul>
        ))}
    </DataPanel>
  );
}
