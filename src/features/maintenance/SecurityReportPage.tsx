import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Wrench } from '@/components/icons';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FileUpload } from '@/components/ui/file-upload';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { assetPhotoMaxBytes, assetPhotoMimeTypes } from '@/features/assets/api';
import { useAuth } from '@/features/auth/useAuth';
import { listFacilities } from '@/features/facilities/api';
import { PhotoGallery } from '@/features/facilities/PhotoGallery';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { hasAnyRole, hasRole } from '@/lib/permissions';
import { createTicket, type TicketPriority, type TicketRow } from './api';
import { ticketPriorities } from './constants';
import { MutationError } from './MutationError';
import { listMyTickets, listTicketTimelines } from './securityApi';

const MAX_PHOTOS = 5;
const touchField = 'min-h-14';
const touchSelect = 'sp-field min-h-14';

/** Large-touch form and "my reports" list for guards (T4.02): a guard opens tickets but never manages them. */
export function SecurityReportPage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const userId = session?.user.id ?? '';
  // Mirrors private.can_create_ticket(): a guard, or a coordinator who finished MFA.
  const canReport =
    hasRole(claims, 'security') || (claims?.aal === 'aal2' && hasAnyRole(claims, ['koordinator_security']));
  const client = useQueryClient();

  const mine = useQuery({
    queryKey: ['security-tickets', estateId, 'mine', userId, claims?.claims_version, claims?.aal],
    queryFn: () => listMyTickets(estateId, userId),
    enabled: Boolean(estateId && userId),
  });
  const ticketIds = mine.data?.map((ticket) => ticket.id) ?? [];
  const timelines = useQuery({
    queryKey: ['security-tickets', estateId, 'timelines', ticketIds.join(','), userId],
    queryFn: () => listTicketTimelines(estateId, ticketIds),
    enabled: ticketIds.length > 0,
  });

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title={t('security_tickets.title')} subtitle={t('security_tickets.subtitle')} backTo="/security" />
      {canReport ? (
        <ReportForm
          estateId={estateId}
          onCreated={() => {
            void client.invalidateQueries({ queryKey: ['security-tickets', estateId] });
            toast.success(t('security_tickets.created'));
          }}
        />
      ) : (
        <Alert variant="warning">{t('security_tickets.mfa_required')}</Alert>
      )}

      <section aria-labelledby="my-reports-heading" className="space-y-3">
        <h2 id="my-reports-heading" className="text-lg font-bold text-text">
          {t('security_tickets.mine')}
        </h2>
        {mine.isPending && <p role="status">{t('common.loading')}</p>}
        {mine.isError && (
          <Alert
            variant="danger"
            title={t(toAppError(mine.error).messageKey)}
            action={
              <Button variant="outline" className="min-h-14" onClick={() => void mine.refetch()}>
                {t('common.retry')}
              </Button>
            }
          />
        )}
        {mine.isSuccess && mine.data.length === 0 && (
          <EmptyState title={t('security_tickets.empty')} icon={<Wrench aria-hidden="true" />} />
        )}
        {mine.isSuccess && mine.data.length > 0 && (
          <ul className="space-y-3">
            {mine.data.map((ticket) => (
              <li key={ticket.id}>
                <TicketCard
                  ticket={ticket}
                  events={timelines.data?.filter((event) => event.ticket_id === ticket.id) ?? []}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ReportForm({ estateId, onCreated }: { estateId: string; onCreated: () => void }) {
  const { t } = useTranslation();
  const [files, setFiles] = useState<File[]>([]);
  const [invalidTitle, setInvalidTitle] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const facilities = useQuery({
    queryKey: ['security-tickets', estateId, 'facilities'],
    queryFn: () => listFacilities(estateId),
    enabled: Boolean(estateId),
  });
  const create = useMutation({
    mutationFn: (variables: {
      title: string;
      description: string;
      priority: TicketPriority;
      facilityId: string | null;
    }) =>
      createTicket(
        estateId,
        {
          title: variables.title,
          description: variables.description,
          priority: variables.priority,
          facility_id: variables.facilityId,
          assignee_id: null,
          vendor_id: null,
          cost_estimate: null,
          scheduled_at: null,
        },
        files,
      ),
    onSuccess: () => {
      setFiles([]);
      setFormKey((value) => value + 1);
      onCreated();
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (create.isPending) return;
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? '').trim();
    const title = read('title');
    setInvalidTitle(title.length < 3);
    if (title.length < 3) return;
    create.mutate({
      title,
      description: read('description'),
      priority: ticketPriorities.find((value) => value === read('priority')) ?? 'medium',
      facilityId: read('facility') || null,
    });
  }

  return (
    <Card>
      <CardTitle>{t('security_tickets.form_title')}</CardTitle>
      <form key={formKey} className="mt-4 space-y-4" onSubmit={submit} noValidate>
        <fieldset disabled={create.isPending} className="min-w-0 space-y-4">
          <FormField
            label={t('maintenance.title_label')}
            required
            error={invalidTitle ? t('maintenance.title_required') : undefined}
          >
            <Input name="title" maxLength={160} className={touchField} />
          </FormField>
          <FormField label={t('maintenance.description')}>
            <Textarea name="description" maxLength={2000} />
          </FormField>
          <FormField label={t('maintenance.facility')}>
            <select className={touchSelect} name="facility" defaultValue="">
              <option value="">{t('maintenance.no_facility')}</option>
              {facilities.data
                ?.filter((facility) => facility.is_active)
                .map(({ id, name }) => (
                  <option key={id} value={id}>{name}</option>
                ))}
            </select>
          </FormField>
          <FormField label={t('maintenance.priority')} required>
            <select className={touchSelect} name="priority" defaultValue="medium">
              {ticketPriorities.map((value) => (
                <option key={value} value={value}>{t(`status.priority.${value}`)}</option>
              ))}
            </select>
          </FormField>
          <fieldset className="space-y-3">
            <legend className="font-semibold">{t('security_tickets.photos')}</legend>
            <FileUpload
              accept={assetPhotoMimeTypes}
              maxBytes={assetPhotoMaxBytes}
              maxFiles={MAX_PHOTOS}
              value={files}
              onChange={setFiles}
              capture
            />
          </fieldset>
        </fieldset>
        <MutationError error={create.error} />
        <Button type="submit" className="min-h-14 w-full" loading={create.isPending}>
          {t('security_tickets.submit')}
        </Button>
      </form>
    </Card>
  );
}

type TimelineEvent = {
  id: string;
  ticket_id: string;
  from_status: TicketRow['status'] | null;
  to_status: TicketRow['status'];
  note: string | null;
  created_at: string;
};

function TicketCard({ ticket, events }: { ticket: TicketRow; events: TimelineEvent[] }) {
  const { t } = useTranslation();
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge domain="ticket" value={ticket.status} />
        <StatusBadge domain="priority" value={ticket.priority} />
      </div>
      <h3 className="text-base font-bold text-text">{ticket.title}</h3>
      <p className="text-sm text-text-muted">
        {ticket.facilities?.name ?? t('maintenance.no_facility')} · {formatDateTime(ticket.created_at)}
      </p>
      {ticket.description ? <p className="text-sm whitespace-pre-line">{ticket.description}</p> : null}
      {ticket.before_photo_paths.length > 0 && (
        <PhotoGallery paths={ticket.before_photo_paths} label={ticket.title} />
      )}
      {events.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold text-text">{t('maintenance.timeline')}</h4>
          <ol className="mt-1 space-y-1.5 border-l-2 border-divider pl-3">
            {events.map((event) => (
              <li key={event.id} className="text-sm">
                <span className="font-medium">{t(`status.ticket.${event.to_status}`)}</span>
                <span className="text-text-muted"> · {formatDateTime(event.created_at)}</span>
                {event.note ? <p className="text-text-muted">{event.note}</p> : null}
              </li>
            ))}
          </ol>
        </div>
      )}
    </Card>
  );
}
