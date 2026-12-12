import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { readVotingRight, saveVotingRight, type VotingRight } from './api';

export function VotingRightsSettings({ estateId }: { estateId: string }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const queryKey = ['estate-settings', estateId, 'voting-right'];
  const setting = useQuery({ queryKey, queryFn: () => readVotingRight(estateId) });
  const save = useMutation({
    mutationFn: (right: VotingRight) => saveVotingRight(estateId, right),
    onSuccess: (right) => {
      client.setQueryData(queryKey, right);
      void client.invalidateQueries({ queryKey: ['estate-settings', estateId] });
      toast.success(t('voting_rights.settings_saved'));
    },
  });

  return (
    <Card className="max-w-lg space-y-3">
      <CardTitle>{t('voting_rights.settings_title')}</CardTitle>
      <p className="text-sm text-text-muted">{t('voting_rights.settings_hint')}</p>
      {setting.isPending && <p role="status">{t('common.loading')}</p>}
      {setting.isError && (
        <Alert variant="danger" title={t('voting_rights.settings_load_failed')} action={
          <Button variant="outline" onClick={() => void setting.refetch()}>{t('common.retry')}</Button>
        } />
      )}
      {setting.isSuccess && (
        <VotingRightsForm key={`${estateId}-${setting.data}`} initial={setting.data} saving={save.isPending}
          failed={save.isError} onSave={save.mutate} />
      )}
    </Card>
  );
}

function VotingRightsForm({ initial, saving, failed, onSave }: {
  initial: VotingRight;
  saving: boolean;
  failed: boolean;
  onSave: (value: VotingRight) => void;
}) {
  const { t } = useTranslation();
  const groupId = useId();
  const [draft, setDraft] = useState(initial);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!saving && draft !== initial) onSave(draft);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <fieldset disabled={saving}>
        <legend className="font-semibold">{t('voting_rights.settings_question')}</legend>
        {(['occupant', 'owner'] as const).map((value) => (
          <label key={value} className="flex min-h-[44px] items-center gap-3">
            <input type="radio" name={groupId} value={value} checked={draft === value}
              onChange={() => setDraft(value)} className="sp-focus h-4 w-4 accent-action" />
            {t(`voting_rights.modes.${value}`)}
          </label>
        ))}
      </fieldset>
      {failed && <Alert variant="danger" title={t('voting_rights.settings_save_failed')} />}
      <Button type="submit" loading={saving} disabled={draft === initial}>{t('voting_rights.settings_save')}</Button>
    </form>
  );
}
