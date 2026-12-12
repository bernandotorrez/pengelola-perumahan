import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Clock, Hourglass, CircleCheck, Plus, Wrench } from '@/components/icons';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { FilterBar } from '@/components/dashboard/FilterBar';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { formatDateTime } from '@/lib/format';
import { toAppError } from '@/lib/errors';
import { useOperationsAccess } from './access';
import { createTicket, listTickets, type TicketInput } from './api';
import { OPEN_STATUSES, ticketPriorities, ticketStatuses } from './constants';
import { TicketFormDialog } from './TicketFormDialog';
import { useTicketOptions } from './useTicketOptions';

export function TicketsPanel() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const { estateId, scope, canCreateTicket } = useOperationsAccess();
  const options = useTicketOptions(canCreateTicket);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [onlyOpen, setOnlyOpen] = useState(true);
  const [creating, setCreating] = useState(false);

  const tickets = useQuery({
    queryKey: ['maintenance', estateId, 'tickets', ...scope],
    queryFn: () => listTickets(estateId),
    enabled: Boolean(estateId),
  });
  const create = useMutation({
    mutationFn: ({ input, files }: { input: TicketInput; files: File[] }) =>
      createTicket(estateId, input, files),
    onSuccess: (id) => {
      setCreating(false);
      void client.invalidateQueries({ queryKey: ['maintenance', estateId] });
      toast.success(t('maintenance.ticket_created'));
      void navigate({ to: '/admin/maintenance/$id', params: { id } });
    },
  });

  const all = tickets.data ?? [];
  const count = (value: string) => all.filter((item) => item.status === value).length;
  const visible = all.filter((item) => {
    const needle = search.trim().toLowerCase();
    return (
      (!onlyOpen || status || OPEN_STATUSES.includes(item.status)) &&
      (!status || item.status === status) &&
      (!priority || item.priority === priority) &&
      (!needle ||
        item.title.toLowerCase().includes(needle) ||
        (item.facilities?.name ?? '').toLowerCase().includes(needle))
    );
  });

  return (
    <div className="space-y-5">
      {tickets.isPending && <p role="status">{t('common.loading')}</p>}
      {tickets.isError && (
        <Alert
          variant="danger"
          title={t(toAppError(tickets.error).messageKey)}
          action={
            <Button variant="outline" onClick={() => void tickets.refetch()}>
              {t('common.retry')}
            </Button>
          }
        />
      )}
      {tickets.isSuccess && (
        <>
          <StatGrid>
            <StatCard label={t('status.ticket.open')} value={count('open')} icon={Wrench} />
            <StatCard
              label={t('status.ticket.scheduled')}
              value={count('scheduled')}
              icon={Clock}
              tone="info"
            />
            <StatCard
              label={t('status.ticket.in_progress')}
              value={count('in_progress')}
              icon={Hourglass}
              tone="warning"
            />
            <StatCard
              label={t('status.ticket.done')}
              value={count('done')}
              icon={CircleCheck}
              tone="success"
            />
          </StatGrid>
          <FilterBar
            label={t('maintenance.filters')}
            actions={
              canCreateTicket ? (
                <Button
                  onClick={() => {
                    create.reset();
                    setCreating(true);
                  }}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  {t('maintenance.new_ticket')}
                </Button>
              ) : undefined
            }
          >
            <FormField label={t('common.search')}>
              <Input
                type="search"
                value={search}
                placeholder={t('maintenance.search_placeholder')}
                onChange={(event) => setSearch(event.target.value)}
              />
            </FormField>
            <FormField label={t('maintenance.status')}>
              <select
                className="sp-field"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option value="">{t('maintenance.all_statuses')}</option>
                {ticketStatuses.map((value) => (
                  <option key={value} value={value}>
                    {t(`status.ticket.${value}`)}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label={t('maintenance.priority')}>
              <select
                className="sp-field"
                value={priority}
                onChange={(event) => setPriority(event.target.value)}
              >
                <option value="">{t('maintenance.all_priorities')}</option>
                {ticketPriorities.map((value) => (
                  <option key={value} value={value}>
                    {t(`status.priority.${value}`)}
                  </option>
                ))}
              </select>
            </FormField>
            <label className="flex min-h-[44px] items-center gap-3 self-end">
              <input
                className="sp-focus h-4 w-4 accent-action"
                type="checkbox"
                checked={onlyOpen}
                onChange={(event) => setOnlyOpen(event.target.checked)}
              />
              {t('maintenance.only_active')}
            </label>
          </FilterBar>
          {visible.length === 0 ? (
            <EmptyState
              title={t(all.length === 0 ? 'maintenance.empty' : 'maintenance.empty_filtered')}
              icon={<Wrench aria-hidden="true" />}
            />
          ) : (
            <DataPanel title={t('maintenance.tickets')} count={visible.length} flush>
              <div {...scrollRegionProps('Tabel tiket perawatan')}>
                <table className="sp-table sp-table--stack">
                  <thead>
                    <tr>
                      <th scope="col">{t('maintenance.title_label')}</th>
                      <th scope="col">{t('maintenance.facility')}</th>
                      <th scope="col">{t('maintenance.priority')}</th>
                      <th scope="col">{t('maintenance.status')}</th>
                      <th scope="col">{t('maintenance.assignee')}</th>
                      <th scope="col">{t('maintenance.scheduled_at')}</th>
                      <th scope="col">{t('maintenance.cost')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((item) => (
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
                        <td data-label={t('maintenance.facility')}>
                          {item.facilities?.name ?? '-'}
                        </td>
                        <td data-label={t('maintenance.priority')}>
                          <StatusBadge domain="priority" value={item.priority} />
                        </td>
                        <td data-label={t('maintenance.status')}>
                          <StatusBadge domain="ticket" value={item.status} />
                        </td>
                        <td data-label={t('maintenance.assignee')}>
                          {(item.assignee_id && options.assigneeNames.get(item.assignee_id)) ||
                            (item.assignee_id ? '…' : t('maintenance.unassigned'))}
                        </td>
                        <td data-label={t('maintenance.scheduled_at')}>
                          {item.scheduled_at ? formatDateTime(item.scheduled_at) : '-'}
                        </td>
                        <td data-label={t('maintenance.cost')} className="num">
                          {item.actual_cost != null ? (
                            <Money amount={item.actual_cost} />
                          ) : item.cost_estimate != null ? (
                            <span title={t('maintenance.cost_estimate')}>
                              <Money amount={item.cost_estimate} />
                            </span>
                          ) : (
                            '-'
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </DataPanel>
          )}
        </>
      )}
      {creating && (
        <TicketFormDialog
          ticket={null}
          saving={create.isPending}
          error={create.error}
          onSave={(input, _kept, files) => create.mutate({ input, files })}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  );
}
