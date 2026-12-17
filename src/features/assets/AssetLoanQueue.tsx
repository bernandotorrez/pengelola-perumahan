import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Package } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DateText } from '@/components/common/DateText';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { useAuth } from '@/features/auth/useAuth';
import { formatRupiah } from '@/lib/format';
import { hasAnyRole } from '@/lib/permissions';
import { assetSelectClass, listAssets, type Asset } from './api';
import { AssetLoanAction } from './AssetLoanActions';
import { AssetPhotos } from './AssetPresentation';
import {
  getLoanApprovals, listAssetLoans, listAssignedLoans, listLoanDisplayNames, listRentalBills, loadAssetTimezone,
  type AssetLoan, type LoanAction, type LoanApproval,
} from './loan-api';

const loanStatuses: AssetLoan['status'][] = ['requested', 'approved', 'borrowed', 'overdue', 'returned', 'rejected', 'cancelled'];
const loanManagerRoles = ['super_admin', 'ketua_rw', 'sekretaris'] as const;

function actionsFor(loan: AssetLoan, canManage: boolean, canCancel: boolean): LoanAction[] {
  const actions: LoanAction[] = [];
  const now = Date.now();
  if (canManage && loan.status === 'requested') {
    if (new Date(loan.end_at).getTime() > now) actions.push('approve');
    actions.push('reject');
  }
  if (canManage && loan.status === 'approved' && new Date(loan.end_at).getTime() > now) actions.push('handover');
  if (canManage && (loan.status === 'borrowed' || loan.status === 'overdue')) actions.push('return');
  if (canCancel && (
    loan.status === 'requested' || (loan.status === 'approved' && new Date(loan.start_at).getTime() > now)
  )) actions.push('cancel');
  return actions;
}

type RentalBill = Awaited<ReturnType<typeof listRentalBills>>[number];

function LoanCard({ loan, asset, timezone, borrower, actions, bill, approval }: {
  loan: AssetLoan;
  asset?: Asset;
  timezone: string;
  borrower?: string;
  actions: LoanAction[];
  bill?: RentalBill;
  approval?: LoanApproval;
}) {
  const { t } = useTranslation();
  const name = asset?.name ?? t('assets.detail');

  return (
    <Card className="space-y-3 break-words">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <CardTitle>{name}</CardTitle>
          {borrower && <p className="text-sm text-text-muted">{t('assets.borrower_name', { name: borrower })}</p>}
        </div>
        <StatusBadge domain="loan" value={loan.status} />
      </div>
      {loan.status === 'requested' && approval && approval.next_approvers.length > 0 && (
        <p className="rounded-lg bg-surface-subtle px-3 py-2 text-sm text-text-muted">
          {t('assets.waiting_level', {
            level: approval.level_done + 1,
            names: approval.next_approvers.map((a) => a.name).join(` ${t('assets.or')} `),
          })}
          {approval.approved_by_me ? ` ${t('assets.approved_by_you')}` : ''}
        </p>
      )}
      <dl className="space-y-2">
        <div>
          <dt className="text-sm text-text-muted">{t('assets.loan_quantity')}</dt>
          <dd>{t('assets.stock', { count: loan.quantity })}</dd>
        </div>
        <div>
          <dt className="text-sm text-text-muted">{t('assets.loan_start')}</dt>
          <dd><DateText value={loan.start_at} mode="datetime" timezone={timezone} /></dd>
        </div>
        <div>
          <dt className="text-sm text-text-muted">{t('assets.loan_end')}</dt>
          <dd><DateText value={loan.end_at} mode="datetime" timezone={timezone} /></dd>
        </div>
        <div>
          <dt className="text-sm text-text-muted">{t('assets.purpose')}</dt>
          <dd className="whitespace-pre-wrap">{loan.purpose}</dd>
        </div>
        {loan.rejection_reason && (
          <div>
            <dt className="text-sm text-text-muted">{t('assets.reject_reason')}</dt>
            <dd>{loan.rejection_reason}</dd>
          </div>
        )}
        {loan.notes && (
          <div>
            <dt className="text-sm text-text-muted">{t('assets.note')}</dt>
            <dd className="whitespace-pre-wrap">{loan.notes}</dd>
          </div>
        )}
        {loan.handover_at && loan.handover_condition && (
          <div className="space-y-1">
            <dt className="text-sm text-text-muted">{t('assets.handover_record')}</dt>
            <dd>
              <DateText value={loan.handover_at} mode="datetime" timezone={timezone} />
              {' · '}{t(`assets.conditions.${loan.handover_condition}`)}
              <AssetPhotos paths={loan.handover_photo_paths} name={t('assets.handover_record')} privatePhotos />
            </dd>
          </div>
        )}
        {loan.returned_at && loan.return_condition && (
          <div className="space-y-1">
            <dt className="text-sm text-text-muted">{t('assets.return_record')}</dt>
            <dd>
              <DateText value={loan.returned_at} mode="datetime" timezone={timezone} />
              {' · '}{t(`assets.conditions.${loan.return_condition}`)}
              <AssetPhotos paths={loan.return_photo_paths} name={t('assets.return_record')} privatePhotos />
            </dd>
          </div>
        )}
      </dl>
      {bill && (
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/tagihan"
            className="sp-focus inline-flex min-h-[44px] items-center font-semibold text-action underline">
            {t('assets.rental_bill_link', { amount: formatRupiah(bill.amount) })}
          </Link>
          <StatusBadge domain="bill" value={bill.status} />
        </div>
      )}
      {actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {actions.map((action) => <AssetLoanAction key={action} loan={loan} action={action} />)}
        </div>
      )}
    </Card>
  );
}

export function AssetLoanQueue({ mode, showHeading = false }: {
  mode: 'admin' | 'borrower' | 'assigned';
  showHeading?: boolean;
}) {
  const { t } = useTranslation();
  const { session, claims } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const viewerId = session?.user.id;
  const [status, setStatus] = useState('');
  const canManage = claims?.aal === 'aal2' && hasAnyRole(claims, loanManagerRoles);
  const queryScope = [estateId, viewerId, claims?.claims_version, claims?.aal];

  const loanQuery = useQuery({
    queryKey: ['assets', estateId, 'loan-list', mode, viewerId, claims?.claims_version, claims?.aal],
    queryFn: () => mode === 'assigned'
      ? listAssignedLoans()
      : listAssetLoans(estateId, mode === 'borrower' ? viewerId : undefined),
    enabled: Boolean(estateId && viewerId),
  });
  const assets = useQuery({
    queryKey: ['assets', estateId, 'loan-assets', ...queryScope],
    queryFn: () => listAssets(estateId, false),
    enabled: Boolean(estateId && viewerId),
  });
  const timezone = useQuery({
    queryKey: ['assets', estateId, 'timezone'],
    queryFn: () => loadAssetTimezone(estateId),
    enabled: Boolean(estateId),
  });
  const userIds = [...new Set(loanQuery.data?.map(({ borrower_id }) => borrower_id))];
  const names = useQuery({
    queryKey: ['assets', estateId, 'loan-names', userIds, ...queryScope],
    queryFn: () => listLoanDisplayNames(userIds),
    enabled: mode !== 'borrower' && userIds.length > 0,
  });
  const loanIds = loanQuery.data?.map(({ id }) => id) ?? [];
  const requestedIds = loanQuery.data?.filter((loan) => loan.status === 'requested').map(({ id }) => id) ?? [];
  const approvals = useQuery({
    queryKey: ['assets', estateId, 'loan-approvals', requestedIds, ...queryScope],
    queryFn: () => getLoanApprovals(requestedIds),
    enabled: Boolean(estateId && viewerId) && requestedIds.length > 0,
  });
  const bills = useQuery({
    queryKey: ['assets', estateId, 'loan-bills', loanIds, ...queryScope],
    queryFn: () => listRentalBills(estateId, loanIds),
    enabled: mode === 'borrower' && loanIds.length > 0,
  });

  if (loanQuery.isPending || assets.isPending || timezone.isPending) return <p role="status">{t('common.loading')}</p>;
  if (loanQuery.isError || assets.isError || timezone.isError) {
    return (
      <Alert variant="danger" title={t('assets.loan_list_error')} action={
        <Button variant="outline" onClick={() => {
          void loanQuery.refetch();
          void assets.refetch();
          void timezone.refetch();
        }}>{t('common.retry')}</Button>
      } />
    );
  }

  const selected = loanQuery.data.filter((loan) => status === '' || status === loan.status);
  const assetById = new Map(assets.data.map((asset) => [asset.id, asset]));
  const nameById = new Map(names.data?.map(({ user_id, full_name }) => [user_id, full_name]));
  const billByLoan = new Map(bills.data?.map((bill) => [bill.asset_loan_id, bill]));
  const approvalByLoan = new Map(approvals.data?.map((entry) => [entry.loan_id, entry]));

  return (
    <section className="space-y-4" aria-label={t(mode === 'assigned' ? 'assets.assigned_loans' : 'assets.loan_queue')}>
      {showHeading && <h2 className="text-lg font-semibold">{t('assets.assigned_loans')}</h2>}
      {loanQuery.data.length > 0 && (
        <div className="max-w-xs">
          <FormField label={t('assets.filter_status')}>
            <select className={assetSelectClass} value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">{t('assets.all_statuses')}</option>
              {loanStatuses.map((value) => <option key={value} value={value}>{t(`status.loan.${value}`)}</option>)}
            </select>
          </FormField>
        </div>
      )}
      {(bills.isError || names.isError) && (
        <Alert variant="warning" title={t(bills.isError ? 'assets.bills_error' : 'assets.names_error')} action={
          <Button variant="outline" onClick={() => void (bills.isError ? bills.refetch() : names.refetch())}>
            {t('common.retry')}
          </Button>
        } />
      )}
      {selected.length ? (
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {selected.map((loan) => {
            const asset = assetById.get(loan.asset_id);
            const mayAct = mode !== 'borrower' && (canManage || asset?.pic_user_id === viewerId);
            const approval = approvalByLoan.get(loan.id);
            // With a matrix for loans only the approver of the next level may decide; hold the buttons back until
            // that is known so a card never offers an action the server would refuse.
            const waitingForMatrix = loan.status === 'requested' && approvals.isPending && requestedIds.length > 0;
            const actions = actionsFor(loan, mayAct, mode === 'borrower' && viewerId === loan.borrower_id)
              .filter((action) => (action === 'approve' || action === 'reject')
                ? !waitingForMatrix && (!approval || approval.can_decide)
                : true);
            return (
              <li key={loan.id} className="min-w-0">
                <LoanCard loan={loan} asset={asset} timezone={timezone.data}
                  borrower={nameById.get(loan.borrower_id)} bill={billByLoan.get(loan.id)}
                  approval={approval} actions={actions} />
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState title={t('assets.no_loans')} icon={<Package aria-hidden="true" />} />
      )}
    </section>
  );
}
