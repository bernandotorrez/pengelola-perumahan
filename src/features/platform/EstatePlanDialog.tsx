import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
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
import { FormField } from '@/components/ui/form-field';
import { platformEstatesKey, setPlatformEstatePlan, type PlatformEstate } from './api';
import { platformErrorKey, toPlatformError } from './errors';

/** Plans sold on the landing page (src/features/landing/pricing.ts); "none" is a custom deal above 500 homes. */
export const PLAN_OPTIONS = [100, 200, 300, 400, 500] as const;
const NONE = 'none';

/** Sets how many homes an estate may register. Render only while open. */
export function EstatePlanDialog({
  estate,
  onClose,
}: {
  estate: PlatformEstate;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [value, setValue] = useState(estate.maxHomes === null ? NONE : String(estate.maxHomes));

  const save = useMutation({
    mutationFn: () => setPlatformEstatePlan(estate.id, value === NONE ? null : Number(value)),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: platformEstatesKey });
      toast.success(t('platform.plan_saved', { name: estate.name }));
      onClose();
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate();
  }

  const failure = save.isError ? toPlatformError(save.error) : null;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !save.isPending) onClose();
      }}
    >
      <DialogContent>
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <DialogHeader className="mb-0">
            <DialogTitle>{t('platform.plan_title', { name: estate.name })}</DialogTitle>
            <DialogDescription>
              {t('platform.plan_desc', { count: estate.unitsCount })}
            </DialogDescription>
          </DialogHeader>
          {failure ? (
            <Alert variant="danger" role="alert">
              {t(platformErrorKey(failure.code))}
            </Alert>
          ) : null}
          <FormField label={t('platform.plan_field')}>
            <select
              className="sp-field"
              value={value}
              onChange={(event) => {
                save.reset();
                setValue(event.target.value);
              }}
            >
              {PLAN_OPTIONS.map((homes) => (
                <option key={homes} value={homes}>
                  {t('platform.plan_option', { count: homes })}
                </option>
              ))}
              <option value={NONE}>{t('platform.plan_none')}</option>
            </select>
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={save.isPending}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {t('platform.plan_save')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
