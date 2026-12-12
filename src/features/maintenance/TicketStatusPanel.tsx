import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FileUpload } from '@/components/ui/file-upload';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Textarea } from '@/components/ui/textarea';
import { assetPhotoMaxBytes, assetPhotoMimeTypes } from '@/features/assets/api';
import { useOperationsAccess } from './access';
import { changeTicketStatus, type Ticket, type TicketStatus } from './api';
import { NEXT_STATUSES } from './constants';
import { fromLocalInput, toLocalInput } from './datetime';
import { MutationError } from './MutationError';

const MAX_PHOTOS = 5;

/** Moves a ticket along open -> scheduled -> in_progress -> done, or cancels it. */
export function TicketStatusPanel({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { estateId } = useOperationsAccess();
  const choices = NEXT_STATUSES[ticket.status];
  const [next, setNext] = useState<TicketStatus>(choices[0] ?? 'cancelled');
  const [cost, setCost] = useState<number | null>(ticket.actual_cost ?? ticket.cost_estimate ?? null);
  const [files, setFiles] = useState<File[]>([]);
  const [problem, setProblem] = useState<'note' | 'schedule' | null>(null);

  const change = useMutation({
    mutationFn: (variables: Parameters<typeof changeTicketStatus>[2]) =>
      changeTicketStatus(estateId, ticket, variables),
    onSuccess: () => {
      setFiles([]);
      void client.invalidateQueries({ queryKey: ['maintenance', estateId] });
      void client.invalidateQueries({ queryKey: ['reports', estateId] });
      void client.invalidateQueries({ queryKey: ['vendors', estateId] });
    },
  });

  if (choices.length === 0) return null;
  const needsNote = next === 'done' || next === 'cancelled';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const note = String(form.get('note') ?? '').trim();
    const scheduledAt = fromLocalInput(String(form.get('scheduled') ?? ''));
    if (needsNote && !note) return setProblem('note');
    if (next === 'scheduled' && !scheduledAt) return setProblem('schedule');
    setProblem(null);
    change.mutate({
      status: next,
      note,
      scheduledAt: next === 'scheduled' ? scheduledAt : undefined,
      actualCost: next === 'done' ? cost : undefined,
      afterFiles: next === 'done' ? files : undefined,
    });
  }

  return (
    <Card className="space-y-4">
      <CardTitle>{t('maintenance.update_status')}</CardTitle>
      <form className="space-y-4" onSubmit={submit} noValidate>
        <FormField label={t('maintenance.next_status')}>
          <select
            className="sp-field"
            value={next}
            onChange={(event) => {
              const value = choices.find((status) => status === event.target.value);
              if (value) {
                setNext(value);
                setProblem(null);
              }
            }}
          >
            {choices.map((value) => (
              <option key={value} value={value}>{t(`maintenance.actions.${value}`)}</option>
            ))}
          </select>
        </FormField>
        {next === 'scheduled' && (
          <FormField
            label={t('maintenance.scheduled_at')}
            required
            error={problem === 'schedule' ? t('maintenance.schedule_required') : undefined}
          >
            <Input name="scheduled" type="datetime-local" defaultValue={toLocalInput(ticket.scheduled_at)} />
          </FormField>
        )}
        {next === 'done' && (
          <>
            <FormField label={t('maintenance.actual_cost')} hint={t('maintenance.actual_cost_hint')}>
              <MoneyInput value={cost} onValueChange={setCost} />
            </FormField>
            <fieldset className="space-y-3">
              <legend className="font-semibold">{t('maintenance.after_photos')}</legend>
              <FileUpload
                accept={assetPhotoMimeTypes}
                maxBytes={assetPhotoMaxBytes}
                maxFiles={Math.max(1, MAX_PHOTOS - ticket.after_photo_paths.length)}
                value={files}
                onChange={setFiles}
                capture
              />
            </fieldset>
          </>
        )}
        <FormField
          label={t(next === 'cancelled' ? 'maintenance.cancel_reason' : next === 'done' ? 'maintenance.completion_note' : 'maintenance.note')}
          required={needsNote}
          error={problem === 'note' ? t('maintenance.note_required') : undefined}
        >
          <Textarea key={next} name="note" maxLength={1000} />
        </FormField>
        <MutationError error={change.error} />
        <Button type="submit" variant={next === 'cancelled' ? 'destructive' : 'primary'} loading={change.isPending}>
          {t(`maintenance.actions.${next}`)}
        </Button>
      </form>
    </Card>
  );
}
