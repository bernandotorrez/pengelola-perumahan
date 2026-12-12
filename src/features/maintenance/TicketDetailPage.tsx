import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Money } from '@/components/common/Money';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { PhotoGallery } from '@/features/facilities/PhotoGallery';
import { formatDateTime } from '@/lib/format';
import { toAppError } from '@/lib/errors';
import { useOperationsAccess } from './access';
import { getTicket, getTicketReport, listTicketEvents, updateTicket, type TicketInput } from './api';
import { OPEN_STATUSES } from './constants';
import { TicketExpensePanel } from './TicketExpensePanel';
import { TicketFormDialog } from './TicketFormDialog';
import { TicketRatingPanel } from './TicketRatingPanel';
import { TicketStatusPanel } from './TicketStatusPanel';
import { useTicketOptions } from './useTicketOptions';

export function TicketDetailPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { estateId, userId, scope, canManageTickets, canCreateTicket, canOpen } = useOperationsAccess();
  const options = useTicketOptions();
  const [editing, setEditing] = useState(false);

  const ticket = useQuery({
    queryKey: ['maintenance', estateId, 'ticket', id, ...scope],
    queryFn: () => getTicket(estateId, id),
    enabled: Boolean(estateId),
  });
  const events = useQuery({
    queryKey: ['maintenance', estateId, 'events', id, ...scope],
    queryFn: () => listTicketEvents(estateId, id),
    enabled: Boolean(estateId),
  });
  const report = useQuery({
    queryKey: ['maintenance', estateId, 'ticket-report', id, ...scope],
    queryFn: () => getTicketReport(id),
    enabled: Boolean(estateId),
  });
  const update = useMutation({
    mutationFn: ({ input, kept, files }: { input: TicketInput; kept: string[]; files: File[] }) => {
      if (!ticket.data) throw new Error('Ticket not loaded');
      return updateTicket(estateId, ticket.data, input, kept, files);
    },
    onSuccess: () => {
      setEditing(false);
      void client.invalidateQueries({ queryKey: ['maintenance', estateId] });
      toast.success(t('maintenance.ticket_saved'));
    },
  });

  const data = ticket.data;
  // The assignee may work the ticket too, as long as they hold a board role with MFA.
  const canAct = Boolean(data) && (canManageTickets || (canCreateTicket && data?.assignee_id === userId));
  const open = data ? OPEN_STATUSES.includes(data.status) : false;
  const names = options.assigneeNames;

  return (
    <div className="space-y-5">
      <PageHeader title={data?.title ?? t('maintenance.title')} backTo="/admin/maintenance" />
      {ticket.isPending && <p role="status">{t('common.loading')}</p>}
      {ticket.isError && <Alert variant="danger">{t(toAppError(ticket.error).messageKey)}</Alert>}
      {ticket.isSuccess && !data && <Alert variant="warning">{t('maintenance.not_found')}</Alert>}
      {data && (
        <>
          <Card className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge domain="ticket" value={data.status} />
              <StatusBadge domain="priority" value={data.priority} />
              {canAct && open && (
                <Button className="ml-auto" variant="outline" size="sm" onClick={() => { update.reset(); setEditing(true); }}>
                  {t('maintenance.edit_ticket')}
                </Button>
              )}
            </div>
            {data.description && <p className="break-words whitespace-pre-wrap">{data.description}</p>}
            <dl className="grid grid-cols-1 gap-x-6 gap-y-3 min-[380px]:grid-cols-2 lg:grid-cols-3">
              <Fact label={t('maintenance.facility')} value={data.facilities?.name ?? '-'} />
              <Fact
                label={t('maintenance.assignee')}
                value={data.assignee_id ? (names.get(data.assignee_id) ?? '…') : t('maintenance.unassigned')}
              />
              <Fact
                label={t('maintenance.vendor')}
                value={
                  data.vendor_id && data.vendors && canOpen('/admin/vendor') ? (
                    <Link
                      to="/admin/vendor/$id"
                      params={{ id: data.vendor_id }}
                      className="sp-focus rounded-md text-action underline"
                    >
                      {data.vendors.name}
                    </Link>
                  ) : (
                    (data.vendors?.name ?? '-')
                  )
                }
              />
              <Fact label={t('maintenance.scheduled_at')} value={data.scheduled_at ? formatDateTime(data.scheduled_at) : '-'} />
              <Fact label={t('maintenance.started_at')} value={data.started_at ? formatDateTime(data.started_at) : '-'} />
              <Fact label={t('maintenance.completed_at')} value={data.completed_at ? formatDateTime(data.completed_at) : '-'} />
              <Fact label={t('maintenance.cost_estimate')} value={data.cost_estimate != null ? <Money amount={data.cost_estimate} /> : '-'} />
              <Fact label={t('maintenance.actual_cost')} value={data.actual_cost != null ? <Money amount={data.actual_cost} /> : '-'} />
            </dl>
            {data.completion_note && (
              <p className="break-words">
                <span className="font-semibold">{t('maintenance.completion_note')}: </span>
                {data.completion_note}
              </p>
            )}
            {report.data && (
              <Alert variant="info" title={t('maintenance.linked_report')}>
                {canOpen('/admin/laporan') ? (
                  <Link
                    to="/admin/laporan/$id"
                    params={{ id: report.data.report_id }}
                    className="sp-focus rounded-md underline"
                  >
                    {report.data.title}
                  </Link>
                ) : (
                  report.data.title
                )}{' '}
                <StatusBadge domain="report" value={report.data.status} />
              </Alert>
            )}
            {data.before_photo_paths.length > 0 && (
              <section className="space-y-2">
                <h3 className="font-semibold">{t('maintenance.before_photos')}</h3>
                <PhotoGallery paths={data.before_photo_paths} label={`${data.title} (${t('maintenance.before_short')})`} />
              </section>
            )}
            {data.after_photo_paths.length > 0 && (
              <section className="space-y-2">
                <h3 className="font-semibold">{t('maintenance.after_photos')}</h3>
                <PhotoGallery paths={data.after_photo_paths} label={`${data.title} (${t('maintenance.after_short')})`} />
              </section>
            )}
          </Card>

          {canAct && <TicketStatusPanel key={data.status} ticket={data} />}
          <TicketExpensePanel ticket={data} vendorName={data.vendors?.name} />
          <TicketRatingPanel ticket={data} />

          <Card className="space-y-3">
            <CardTitle>{t('maintenance.timeline')}</CardTitle>
            {events.isError && <Alert variant="danger">{t(toAppError(events.error).messageKey)}</Alert>}
            <ol className="space-y-3 border-s-2 border-divider ps-4">
              {events.data?.map((event) => (
                <li key={event.id} className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge domain="ticket" value={event.to_status} />
                    <span className="text-sm text-text-muted">{formatDateTime(event.created_at)}</span>
                    {event.actor_id && names.get(event.actor_id) && (
                      <span className="text-sm text-text-muted">· {names.get(event.actor_id)}</span>
                    )}
                  </div>
                  {event.note && <p className="break-words text-sm">{event.note}</p>}
                </li>
              ))}
            </ol>
          </Card>
        </>
      )}
      {editing && data && (
        <TicketFormDialog
          ticket={data}
          saving={update.isPending}
          error={update.error}
          onSave={(input, kept, files) => update.mutate({ input, kept, files })}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="min-w-0 break-words">
      <dt className="text-sm text-text-muted">{label}</dt>
      <dd className="font-semibold text-text">{value}</dd>
    </div>
  );
}
