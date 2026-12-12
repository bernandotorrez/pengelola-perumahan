import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { listCashAccounts, listCashCategories } from '@/features/finance/api';
import { formatDate } from '@/lib/format';
import { useOperationsAccess } from './access';
import { listTicketExpenses, recordTicketExpense, type Ticket } from './api';
import { MutationError } from './MutationError';

/** Actual cost of a finished ticket and the optional prefilled cash expense linked to it. */
export function TicketExpensePanel({ ticket, vendorName }: { ticket: Ticket; vendorName?: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { estateId, scope, canRecordExpense, canOpen } = useOperationsAccess();
  const cost = ticket.actual_cost ?? 0;
  const enabled = Boolean(estateId) && ticket.status === 'done' && cost > 0;

  const expenses = useQuery({
    queryKey: ['maintenance', estateId, 'expenses', ticket.id, ...scope],
    queryFn: () => listTicketExpenses(estateId, ticket.id),
    enabled,
  });
  const live = expenses.data?.filter((item) => item.status === 'posted' || item.status === 'pending_approval') ?? [];
  const canPost = canRecordExpense && expenses.isSuccess && live.length === 0;
  const accounts = useQuery({
    queryKey: ['finance', 'cash-accounts', ...scope],
    queryFn: listCashAccounts,
    enabled: canPost,
  });
  const categories = useQuery({
    queryKey: ['finance', 'cash-categories', ...scope],
    queryFn: listCashCategories,
    enabled: canPost,
  });
  const [account, setAccount] = useState('');
  const expenseCategories = categories.data?.filter((item) => item.direction === 'out' && item.is_active) ?? [];
  const [category, setCategory] = useState('');
  const defaultCategory = expenseCategories.find((item) => item.code === 'maintenance')?.id ?? '';
  const activeAccounts = accounts.data?.filter((item) => item.is_active) ?? [];

  const post = useMutation({
    mutationFn: () =>
      recordTicketExpense(
        ticket.id,
        account || activeAccounts[0]?.id || '',
        category || defaultCategory,
      ),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['maintenance', estateId, 'expenses', ticket.id] });
      void client.invalidateQueries({ queryKey: ['vendors', estateId] });
      toast.success(t('maintenance.expense_recorded'));
    },
  });

  if (!enabled) return null;

  function submit(event: FormEvent) {
    event.preventDefault();
    post.mutate();
  }

  return (
    <Card className="space-y-4">
      <CardTitle>{t('maintenance.expense')}</CardTitle>
      {expenses.isPending && <p role="status">{t('common.loading')}</p>}
      {expenses.isError && <MutationError error={expenses.error} />}
      {live.map((item) => (
        <div key={item.id} className="flex flex-wrap items-center gap-2">
          <span className="font-semibold"><Money amount={item.amount} /></span>
          <StatusBadge domain="cash_tx" value={item.status} />
          <span className="text-sm text-text-muted">{formatDate(item.trx_date)}</span>
          {canOpen('/admin/kas/transaksi') && (
            <Link to="/admin/kas/transaksi" className="sp-focus rounded-md text-action underline">
              {t('maintenance.open_cash')}
            </Link>
          )}
        </div>
      ))}
      {canPost && (
        <form className="space-y-4" onSubmit={submit}>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <dt className="text-sm text-text-muted">{t('maintenance.actual_cost')}</dt>
              <dd className="font-semibold"><Money amount={cost} /></dd>
            </div>
            <div>
              <dt className="text-sm text-text-muted">{t('maintenance.vendor')}</dt>
              <dd className="font-semibold">{vendorName ?? '-'}</dd>
            </div>
          </dl>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label={t('maintenance.cash_account')} required>
              <select className="sp-field" value={account || activeAccounts[0]?.id || ''} onChange={(event) => setAccount(event.target.value)}>
                {activeAccounts.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </FormField>
            <FormField label={t('maintenance.cash_category')} required>
              <select className="sp-field" value={category || defaultCategory} onChange={(event) => setCategory(event.target.value)}>
                {expenseCategories.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </FormField>
          </div>
          <Alert variant="info">{t('maintenance.expense_threshold_note')}</Alert>
          <MutationError error={post.error} />
          <Button type="submit" loading={post.isPending} disabled={activeAccounts.length === 0 || expenseCategories.length === 0}>
            {t('maintenance.record_expense')}
          </Button>
        </form>
      )}
      {!canRecordExpense && live.length === 0 && expenses.isSuccess && (
        <p className="text-sm text-text-muted">{t('maintenance.expense_pending_treasurer')}</p>
      )}
    </Card>
  );
}
