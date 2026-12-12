import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { ManageReportActions } from '@/features/reports/ManageReportActions';
import type { Report } from '@/features/reports/api';
import { useOperationsAccess } from './access';
import { convertReportToTicket, getReportTicket } from './api';
import { ticketPriorities } from './constants';
import { MutationError } from './MutationError';
import { useTicketOptions } from './useTicketOptions';

/** Report handling for staff: direct handling, or hand the report over to a maintenance ticket. */
export function ReportTicketActions({ report, estateId }: { report: Report; estateId: string }) {
  const { t } = useTranslation();
  const { scope, canOpen } = useOperationsAccess();
  const link = useQuery({
    queryKey: ['maintenance', estateId, 'report-ticket', report.id, ...scope],
    queryFn: () => getReportTicket(report.id),
    enabled: report.can_manage,
  });
  const active = report.status === 'new' || report.status === 'in_progress';
  const ticket = link.data;

  return (
    <>
      {ticket && (
        <Card className="space-y-2">
          <CardTitle>{t('maintenance.report_ticket_title')}</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            {canOpen('/admin/maintenance') ? (
              <Link
                to="/admin/maintenance/$id"
                params={{ id: ticket.ticket_id }}
                className="sp-focus rounded-md font-semibold text-action underline"
              >
                {ticket.title}
              </Link>
            ) : (
              <span className="font-semibold">{ticket.title}</span>
            )}
            <StatusBadge domain="ticket" value={ticket.status} />
          </div>
          <p className="text-sm text-text-muted">{t('maintenance.report_follows_ticket')}</p>
        </Card>
      )}
      {link.isSuccess && (
        <ManageReportActions report={report} estateId={estateId} statusLocked={Boolean(ticket)} />
      )}
      {link.isSuccess && !ticket && active && report.can_manage && (
        <ConvertToTicket report={report} estateId={estateId} />
      )}
    </>
  );
}

function ConvertToTicket({ report, estateId }: { report: Report; estateId: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const navigate = useNavigate();
  const options = useTicketOptions();
  const { canOpen } = useOperationsAccess();
  const [priority, setPriority] = useState<(typeof ticketPriorities)[number]>('medium');
  const [facility, setFacility] = useState('');
  const convert = useMutation({
    mutationFn: () => convertReportToTicket(report.id, priority, facility || null),
    onSuccess: (id) => {
      void client.invalidateQueries({ queryKey: ['maintenance', estateId] });
      void client.invalidateQueries({ queryKey: ['reports', estateId] });
      toast.success(t('maintenance.report_converted'));
      // Roles without the maintenance menu (e.g. the security coordinator) stay on the report.
      if (canOpen('/admin/maintenance')) void navigate({ to: '/admin/maintenance/$id', params: { id } });
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    convert.mutate();
  }

  return (
    <Card className="space-y-3">
      <CardTitle>{t('maintenance.convert_title')}</CardTitle>
      <p className="text-sm text-text-muted">{t('maintenance.convert_hint')}</p>
      <form className="space-y-3" onSubmit={submit}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label={t('maintenance.priority')} required>
            <select
              className="sp-field"
              value={priority}
              onChange={(event) => {
                const next = ticketPriorities.find((value) => value === event.target.value);
                if (next) setPriority(next);
              }}
            >
              {ticketPriorities.map((value) => (
                <option key={value} value={value}>{t(`status.priority.${value}`)}</option>
              ))}
            </select>
          </FormField>
          <FormField label={t('maintenance.facility')}>
            <select className="sp-field" value={facility} onChange={(event) => setFacility(event.target.value)}>
              <option value="">{t('maintenance.no_facility')}</option>
              {options.facilities.map(({ id, name }) => (
                <option key={id} value={id}>{name}</option>
              ))}
            </select>
          </FormField>
        </div>
        <MutationError error={convert.error} />
        <Button type="submit" variant="outline" loading={convert.isPending}>
          {t('maintenance.convert_action')}
        </Button>
      </form>
    </Card>
  );
}
