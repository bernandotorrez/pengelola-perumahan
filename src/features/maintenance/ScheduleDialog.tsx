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
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { maintenanceIntervals } from './constants';
import { MutationError } from './MutationError';
import { useTicketOptions } from './useTicketOptions';
import type { Schedule, ScheduleDraft } from './api';

export function ScheduleDialog({
  schedule,
  saving,
  error,
  onSave,
  onClose,
}: {
  schedule: Schedule | null;
  saving: boolean;
  error: unknown;
  onSave: (draft: ScheduleDraft) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const options = useTicketOptions();
  const [errors, setErrors] = useState<{ title?: boolean; facility?: boolean; due?: boolean }>({});

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? '').trim();
    const title = read('title');
    const facility = read('facility');
    const due = read('due');
    const next = { title: title.length < 3, facility: !facility, due: !due };
    setErrors(next);
    if (next.title || next.facility || next.due) return;
    const lead = Number(read('lead'));
    onSave({
      title,
      facility_id: facility,
      interval: maintenanceIntervals.find((value) => value === read('interval')) ?? 'monthly',
      next_due_date: due,
      lead_days: Number.isInteger(lead) && lead >= 0 && lead <= 60 ? lead : 7,
      vendor_id: read('vendor') || null,
      assignee_id: read('assignee') || null,
      is_active: schedule ? form.has('active') : true,
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t(schedule ? 'maintenance.edit_schedule' : 'maintenance.new_schedule')}</DialogTitle>
          <DialogDescription>{t('maintenance.schedule_hint')}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit} noValidate>
          <FormField
            label={t('maintenance.title_label')}
            required
            error={errors.title ? t('maintenance.title_required') : undefined}
          >
            <Input name="title" defaultValue={schedule?.title} maxLength={160} />
          </FormField>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              label={t('maintenance.facility')}
              required
              error={errors.facility ? t('maintenance.facility_required') : undefined}
            >
              <select className="sp-field" name="facility" defaultValue={schedule?.facility_id ?? ''}>
                <option value="">{t('maintenance.choose_facility')}</option>
                {options.facilities.map(({ id, name }) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </select>
            </FormField>
            <FormField label={t('maintenance.interval')} required>
              <select className="sp-field" name="interval" defaultValue={schedule?.interval ?? 'monthly'}>
                {maintenanceIntervals.map((value) => (
                  <option key={value} value={value}>{t(`maintenance.intervals.${value}`)}</option>
                ))}
              </select>
            </FormField>
            <FormField
              label={t('maintenance.next_due')}
              required
              error={errors.due ? t('maintenance.due_required') : undefined}
            >
              <Input name="due" type="date" defaultValue={schedule?.next_due_date} />
            </FormField>
            <FormField label={t('maintenance.lead_days')} hint={t('maintenance.lead_days_hint')} required>
              <Input name="lead" type="number" min={0} max={60} defaultValue={schedule?.lead_days ?? 7} />
            </FormField>
            <FormField label={t('maintenance.vendor')}>
              <select className="sp-field" name="vendor" defaultValue={schedule?.vendor_id ?? ''}>
                <option value="">{t('maintenance.no_vendor')}</option>
                {options.vendors.map(({ id, name }) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </select>
            </FormField>
            <FormField label={t('maintenance.assignee')}>
              <select className="sp-field" name="assignee" defaultValue={schedule?.assignee_id ?? ''}>
                <option value="">{t('maintenance.unassigned')}</option>
                {options.assignees.map(({ user_id, full_name }) => (
                  <option key={user_id} value={user_id}>{full_name}</option>
                ))}
              </select>
            </FormField>
          </div>
          {schedule && (
            <label className="flex min-h-[44px] items-center gap-3">
              <input
                className="sp-focus h-4 w-4 accent-action"
                type="checkbox"
                name="active"
                defaultChecked={schedule.is_active}
              />
              {t('maintenance.schedule_active')}
            </label>
          )}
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
