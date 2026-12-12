import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { localDateTime, localToIso } from '@/features/events/calendar';
import { pollErrorKey, updatePollStatus, type Poll, type PollOperation } from './api';

export type PollAction = { poll: Poll; type: PollOperation['type'] };

type Props = {
  action: PollAction;
  zone: string;
  onClose: () => void;
  onSuccess: () => void;
  restoreFocus: (event: Event) => void;
};

export function PollActionDialog({ action, zone, onClose, onSuccess, restoreFocus }: Props) {
  const { t } = useTranslation();
  const { poll, type } = action;
  const [value, setValue] = useState(type === 'extend' ? localDateTime(poll.closes_at, zone) : '');
  const [validation, setValidation] = useState('');
  const update = useMutation({
    mutationFn: (operation: PollOperation) => updatePollStatus(poll.id, operation),
    onSuccess,
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (update.isPending) return;
    if (type === 'open') {
      update.mutate({ type });
    } else if (type === 'extend') {
      const deadline = localToIso(value, zone);
      if (Date.parse(deadline) <= Date.parse(poll.closes_at)) {
        setValidation('voting_admin.invalid_extension');
      } else {
        update.mutate({ type, deadline });
      }
    } else if (!value.trim()) {
      setValidation('voting_admin.reason_required');
    } else {
      update.mutate({ type, reason: value.trim() });
    }
  }

  const actionLabel = t('voting_admin.actions.' + type);
  const error =
    validation || (update.isError ? pollErrorKey(update.error, 'voting_admin.action_error') : '');
  const changeValue = (next: string) => {
    setValue(next);
    setValidation('');
    update.reset();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && !update.isPending && onClose()}>
      <DialogContent onCloseAutoFocus={restoreFocus}>
        <DialogHeader>
          <DialogTitle>{actionLabel}</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {t('voting_admin.confirm.' + type, { title: poll.title })}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit}>
          {type === 'extend' && (
            <label className="block space-y-1 text-sm font-semibold">
              <span>{t('voting_admin.new_deadline', { zone })}</span>
              <Input
                type="datetime-local"
                required
                value={value}
                onChange={(event) => changeValue(event.target.value)}
                aria-invalid={Boolean(validation) || undefined}
                aria-describedby={error ? 'voting-action-error' : undefined}
                disabled={update.isPending}
              />
            </label>
          )}
          {(type === 'cancel' || type === 'close') && (
            <label className="block space-y-1 text-sm font-semibold">
              <span>{t('voting_admin.reason')}</span>
              <Textarea
                required
                maxLength={500}
                value={value}
                onChange={(event) => changeValue(event.target.value)}
                aria-invalid={Boolean(validation) || undefined}
                aria-describedby={error ? 'voting-action-error' : undefined}
                disabled={update.isPending}
              />
            </label>
          )}
          {error && <Alert id="voting-action-error" variant="danger" title={t(error)} />}
          <DialogFooter>
            <Button variant="outline" onClick={onClose} disabled={update.isPending}>
              {t('common.back')}
            </Button>
            <Button
              type="submit"
              variant={type === 'cancel' || type === 'close' ? 'destructive' : 'primary'}
              loading={update.isPending}
            >
              {actionLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
