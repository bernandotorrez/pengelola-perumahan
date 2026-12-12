import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FileUpload } from '@/components/ui/file-upload';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Textarea } from '@/components/ui/textarea';
import { assetPhotoMaxBytes, assetPhotoMimeTypes } from '@/features/assets/api';
import { PhotoGallery } from '@/features/facilities/PhotoGallery';
import { ticketPriorities } from './constants';
import { fromLocalInput, toLocalInput } from './datetime';
import { MutationError } from './MutationError';
import { useTicketOptions } from './useTicketOptions';
import type { Ticket, TicketInput } from './api';

const MAX_PHOTOS = 5;

export function TicketFormDialog({
  ticket,
  saving,
  error,
  onSave,
  onClose,
}: {
  ticket: Ticket | null;
  saving: boolean;
  error: unknown;
  onSave: (input: TicketInput, keptPhotos: string[], files: File[]) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const options = useTicketOptions();
  const [cost, setCost] = useState<number | null>(ticket?.cost_estimate ?? null);
  const [photos, setPhotos] = useState(ticket?.before_photo_paths ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [invalidTitle, setInvalidTitle] = useState(false);
  const slots = Math.max(0, MAX_PHOTOS - photos.length);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? '').trim();
    const title = read('title');
    setInvalidTitle(title.length < 3);
    if (title.length < 3) return;
    const priority = ticketPriorities.find((value) => value === read('priority')) ?? 'medium';
    onSave(
      {
        title,
        description: read('description'),
        priority,
        facility_id: read('facility') || null,
        assignee_id: read('assignee') || null,
        vendor_id: read('vendor') || null,
        cost_estimate: cost,
        scheduled_at: ticket?.status === 'scheduled' ? fromLocalInput(read('scheduled')) : (ticket?.scheduled_at ?? null),
      },
      photos,
      files,
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t(ticket ? 'maintenance.edit_ticket' : 'maintenance.new_ticket')}</DialogTitle>
          <DialogDescription>{t('maintenance.form_hint')}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit} noValidate>
          <FormField
            label={t('maintenance.title_label')}
            required
            error={invalidTitle ? t('maintenance.title_required') : undefined}
          >
            <Input name="title" defaultValue={ticket?.title} maxLength={160} />
          </FormField>
          <FormField label={t('maintenance.description')}>
            <Textarea name="description" defaultValue={ticket?.description ?? ''} maxLength={2000} />
          </FormField>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label={t('maintenance.priority')} required>
              <select className="sp-field" name="priority" defaultValue={ticket?.priority ?? 'medium'}>
                {ticketPriorities.map((value) => (
                  <option key={value} value={value}>{t(`status.priority.${value}`)}</option>
                ))}
              </select>
            </FormField>
            <FormField label={t('maintenance.facility')}>
              <select className="sp-field" name="facility" defaultValue={ticket?.facility_id ?? ''}>
                <option value="">{t('maintenance.no_facility')}</option>
                {options.facilities.map(({ id, name }) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </select>
            </FormField>
            <FormField label={t('maintenance.assignee')}>
              <select className="sp-field" name="assignee" defaultValue={ticket?.assignee_id ?? ''}>
                <option value="">{t('maintenance.unassigned')}</option>
                {options.assignees.map(({ user_id, full_name }) => (
                  <option key={user_id} value={user_id}>{full_name}</option>
                ))}
              </select>
            </FormField>
            <FormField label={t('maintenance.vendor')}>
              <select className="sp-field" name="vendor" defaultValue={ticket?.vendor_id ?? ''}>
                <option value="">{t('maintenance.no_vendor')}</option>
                {options.vendors.map(({ id, name }) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </select>
            </FormField>
            <FormField label={t('maintenance.cost_estimate')}>
              <MoneyInput value={cost} onValueChange={setCost} />
            </FormField>
            {ticket?.status === 'scheduled' && (
              <FormField label={t('maintenance.scheduled_at')} required>
                <Input name="scheduled" type="datetime-local" defaultValue={toLocalInput(ticket.scheduled_at)} required />
              </FormField>
            )}
          </div>
          <fieldset className="space-y-3">
            <legend className="font-semibold">{t('maintenance.before_photos')}</legend>
            {ticket && photos.length > 0 && (
              <ul className="space-y-2">
                {photos.map((path, index) => (
                  <li key={path} className="space-y-1">
                    <PhotoGallery paths={[path]} label={ticket.title} />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPhotos((previous) => previous.filter((value) => value !== path))}
                    >
                      {t('maintenance.remove_photo', { index: index + 1 })}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {slots > 0 && (
              <FileUpload
                accept={assetPhotoMimeTypes}
                maxBytes={assetPhotoMaxBytes}
                maxFiles={slots}
                value={files}
                onChange={setFiles}
                capture
              />
            )}
          </fieldset>
          <MutationError error={error} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={saving} disabled={options.pending}>{t('common.save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
