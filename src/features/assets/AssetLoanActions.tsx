import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import { FileUpload } from '@/components/ui/file-upload';
import { FormField } from '@/components/ui/form-field';
import { Textarea } from '@/components/ui/textarea';
import { assetPhotoMaxBytes, assetPhotoMimeTypes, assetSelectClass } from './api';
import { assetConditions } from './AssetEditor';
import { updateLoan, type AssetLoan, type LoanAction } from './loan-api';

const needsPhoto = (action: LoanAction) => action === 'handover' || action === 'return';

export function AssetLoanAction({ loan, action }: { loan: AssetLoan; action: LoanAction }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const formId = useId();
  const [opened, setOpened] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [condition, setCondition] = useState<AssetLoan['handover_condition']>(null);
  const [invalid, setInvalid] = useState('');
  const title = t(`assets.actions.${action}`);
  const update = useMutation({
    mutationFn: (text: string) => updateLoan(loan.estate_id, loan.id, action, { text, condition, files }),
    onSuccess: () => {
      setOpened(false);
      void queryClient.invalidateQueries({ queryKey: ['assets', loan.estate_id] });
      void queryClient.invalidateQueries({ queryKey: ['bills'] });
      toast.success(t('assets.loan_updated'));
    },
    // A refused action usually means the card is stale (someone else decided, or this person already took their
    // level): load the list again so the card shows the real state.
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ['assets', loan.estate_id] });
    },
  });

  function changeOpen(next: boolean) {
    if (update.isPending) return;
    setOpened(next);
    setInvalid('');
    setFiles([]);
    setCondition(null);
    update.reset();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (update.isPending) return;
    const data = new FormData(event.currentTarget);
    const text = String(data.get('text') ?? '').trim();
    if (action === 'reject' && !text) {
      setInvalid(t('assets.reject_reason_required'));
      return;
    }
    if (needsPhoto(action) && files.length === 0) {
      setInvalid(t('assets.condition_photo_required'));
      return;
    }
    setInvalid('');
    update.mutate(text);
  }

  let failure = invalid;
  if (update.isError) {
    const error = update.error;
    failure = t('assets.action_error');
    if (typeof error === 'object' && error && 'message' in error) {
      if (error.message === 'asset.unavailable' && 'details' in error && /^\d+$/.test(String(error.details))) {
        failure = t('assets.available_amount', { count: Number(error.details) });
      } else if (error.message === 'asset.invalid_loan_status') {
        failure = t('assets.invalid_status');
      } else if ('code' in error && error.code === '42501') {
        failure = t('assets.not_your_turn');
      }
    }
  }

  return (
    <Dialog open={opened} onOpenChange={changeOpen}>
      <DialogTrigger asChild><Button variant="outline">{title}</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{t(`assets.action_details.${action}`)}</DialogDescription>
        </DialogHeader>
        <form id={formId} onSubmit={submit}>
          <fieldset className="space-y-3" disabled={update.isPending}>
            {needsPhoto(action) && (
              <>
                <FormField label={t('assets.condition')} required>
                  <select className={assetSelectClass} value={condition ?? ''} required
                    onChange={(event) => setCondition(assetConditions.find((value) => value === event.target.value) ?? null)}>
                    <option value="">{t('assets.select_condition')}</option>
                    {assetConditions.map((value) => <option key={value} value={value}>{t(`assets.conditions.${value}`)}</option>)}
                  </select>
                </FormField>
                <fieldset className="space-y-2">
                  <legend className="font-semibold">{t('assets.condition_photos')}</legend>
                  <FileUpload accept={assetPhotoMimeTypes} maxBytes={assetPhotoMaxBytes} maxFiles={5}
                    value={files} onChange={setFiles} capture />
                </fieldset>
              </>
            )}
            {(action === 'reject' || needsPhoto(action)) && (
              <FormField label={t(action === 'reject' ? 'assets.reject_reason' : 'assets.note')} required={action === 'reject'}>
                <Textarea name="text" maxLength={500} rows={3} required={action === 'reject'} />
              </FormField>
            )}
            {failure && <Alert variant="danger" title={failure} />}
          </fieldset>
        </form>
        <DialogFooter>
          <Button variant="outline" disabled={update.isPending} onClick={() => changeOpen(false)}>{t('common.back')}</Button>
          <Button type="submit" form={formId} variant={action === 'cancel' || action === 'reject' ? 'destructive' : 'primary'}
            loading={update.isPending}>{title}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
