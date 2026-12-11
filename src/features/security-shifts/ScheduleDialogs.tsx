import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { toAppError } from '@/lib/errors';
import {
  cancelSecurityShift,
  copySecuritySchedule,
  saveSecurityShift,
  type RosterShift,
  type SecurityPost,
  type SecurityStaff,
  type ShiftTemplate,
} from './api';
import { getCopyDates } from './calendar';

const selectClassName = 'focus-ring min-h-[44px] w-full rounded-[10px] border border-border-control bg-surface px-3 py-2 text-text';

type DialogProps = {
  onClose: () => void;
  onClosed: () => void;
};

export function AssignShiftDialog({
  shift,
  initialDate,
  staff,
  posts,
  templates,
  onSaved,
  onClose,
  onClosed,
}: DialogProps & {
  shift?: RosterShift;
  initialDate: string;
  staff: SecurityStaff[];
  posts: SecurityPost[];
  templates: ShiftTemplate[];
  onSaved: (date: string) => void;
}) {
  const { t } = useTranslation();
  const [confirmCancellation, setConfirmCancellation] = useState(false);
  const save = useMutation({
    mutationFn: saveSecurityShift,
    onSuccess: (_, values) => onSaved(values.p_shift_date),
  });
  const cancel = useMutation({
    mutationFn: cancelSecurityShift,
    onSuccess: () => onSaved(shift?.shift_date ?? initialDate),
  });
  const error = save.error ?? cancel.error;
  const pending = save.isPending || cancel.isPending;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    save.mutate({
      p_shift_id: shift?.shift_id,
      p_shift_date: String(values.get('date')),
      p_post_id: String(values.get('post')),
      p_template_id: String(values.get('template')),
      p_user_id: String(values.get('officer')),
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onClose()}>
      <DialogContent onCloseAutoFocus={(event) => { event.preventDefault(); onClosed(); }}>
        <DialogHeader>
          <DialogTitle>
            {t(shift ? 'securitySchedule.editShift' : 'securitySchedule.addShift')}
          </DialogTitle>
          <DialogDescription>{t('securitySchedule.assignDescription')}</DialogDescription>
        </DialogHeader>
        {error && <Alert className="mb-3" variant="danger">{t(toAppError(error).messageKey)}</Alert>}
        {confirmCancellation && shift ? (
          <>
            <Alert variant="warning" title={t('securitySchedule.cancelShift')}>{t('securitySchedule.cancelDescription')}</Alert>
            <DialogFooter>
              <Button variant="outline" disabled={pending} onClick={() => setConfirmCancellation(false)}>
                {t('common.back')}
              </Button>
              <Button variant="destructive" loading={pending} onClick={() => cancel.mutate(shift.shift_id)}>
                {t('securitySchedule.cancelShift')}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <FormField label={t('securitySchedule.date')} required>
              <Input type="date" name="date" required defaultValue={shift?.shift_date ?? initialDate} />
            </FormField>
            <FormField label={t('securitySchedule.officer')} required>
              <select name="officer" required defaultValue={shift?.user_id ?? ''} className={selectClassName}>
                <option value="" disabled>{t('securitySchedule.chooseOfficer')}</option>
                {staff.map((officer) => (
                  <option key={officer.user_id} value={officer.user_id}>{officer.full_name}</option>
                ))}
              </select>
            </FormField>
            <FormField label={t('securitySchedule.post')} required>
              <select name="post" required defaultValue={shift?.post_id ?? posts[0]?.id ?? ''} className={selectClassName}>
                <option value="" disabled>{t('securitySchedule.choosePost')}</option>
                {posts.map((post) => <option key={post.id} value={post.id}>{post.name}</option>)}
              </select>
            </FormField>
            <FormField label={t('securitySchedule.template')} required>
              <select name="template" required defaultValue={shift?.template_id ?? ''} className={selectClassName}>
                <option value="" disabled>{t('securitySchedule.chooseTemplate')}</option>
                {templates.map((template) => (
                  <option key={template.id} value={template.id}>
                    {template.name} ({template.start_time.slice(0, 5)}–{template.end_time.slice(0, 5)})
                  </option>
                ))}
              </select>
            </FormField>
            <DialogFooter className="flex-wrap">
              {shift && (
                <Button type="button" variant="outline" disabled={pending} onClick={() => {
                  save.reset();
                  setConfirmCancellation(true);
                }}>
                  {t('securitySchedule.cancelShift')}
                </Button>
              )}
              <DialogClose asChild>
                <Button type="button" variant="outline" disabled={pending}>{t('common.close')}</Button>
              </DialogClose>
              <Button type="submit" loading={pending}>{t('common.save')}</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function CopyScheduleDialog({
  monthStart,
  onCopied,
  onClose,
  onClosed,
}: DialogProps & {
  monthStart: string;
  onCopied: (result: Awaited<ReturnType<typeof copySecuritySchedule>>, start: string) => void;
}) {
  const { t } = useTranslation();
  const [period, setPeriod] = useState<'week' | 'month'>('month');
  const copy = useMutation({
    mutationFn: copySecuritySchedule,
    onSuccess: (result, values) => onCopied(result, values.p_to_start),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    copy.mutate(getCopyDates(String(form.get('start')), period));
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !copy.isPending && onClose()}>
      <DialogContent onCloseAutoFocus={(event) => { event.preventDefault(); onClosed(); }}>
        <DialogHeader>
          <DialogTitle>{t('securitySchedule.copy')}</DialogTitle>
          <DialogDescription>{t('securitySchedule.copyDescription')}</DialogDescription>
        </DialogHeader>
        {copy.error && <Alert className="mb-3" variant="danger">{t(toAppError(copy.error).messageKey)}</Alert>}
        <form onSubmit={submit} className="space-y-4">
          <FormField label={t('securitySchedule.copySource')} required>
            <select value={period} onChange={(event) => setPeriod(event.target.value === 'week' ? 'week' : 'month')} className={selectClassName}>
              <option value="month">{t('securitySchedule.copyPreviousMonth')}</option>
              <option value="week">{t('securitySchedule.copyPreviousWeek')}</option>
            </select>
          </FormField>
          <FormField label={t('securitySchedule.copyStart')} required>
            <Input key={period} name="start" type="date" defaultValue={monthStart} readOnly={period === 'month'} required />
          </FormField>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={copy.isPending}>{t('common.close')}</Button>
            </DialogClose>
            <Button type="submit" loading={copy.isPending}>{t('common.copy')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
