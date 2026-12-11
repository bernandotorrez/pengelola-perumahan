import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/useAuth';
import { AppError, toAppError } from '@/lib/errors';
import { hasAnyRole } from '@/lib/permissions';
import { readVisitorWatchlist, saveWatchlistEntry, type WatchlistEntry } from './visitorHistoryApi';

export function VisitorWatchlist() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const allowed = hasAnyRole(claims, ['koordinator_security', 'super_admin']);
  const [editor, setEditor] = useState<'new' | WatchlistEntry>();
  const queryClient = useQueryClient();
  const entries = useQuery({
    queryKey: ['visitor-watchlist', estateId, session?.user.id],
    queryFn: () => readVisitorWatchlist(estateId),
    enabled: Boolean(estateId && allowed),
  });
  const save = useMutation({
    mutationFn: ({ form, id }: { form: FormData; id?: string }) => {
      const name = String(form.get('name') ?? '').trim();
      const vehiclePlate = String(form.get('plate') ?? '').trim();
      const reason = String(form.get('reason') ?? '').trim();
      if ((!name && !vehiclePlate) || !reason) {
        throw new AppError('INVALID_WATCHLIST', 'visitor_history.invalid_entry');
      }
      return saveWatchlistEntry(estateId, id, {
        name: name || null, vehicle_plate: vehiclePlate || null, reason, is_active: form.has('active'),
      });
    },
    onSuccess: () => {
      setEditor(undefined);
      void queryClient.invalidateQueries({ queryKey: ['visitor-watchlist', estateId] });
    },
  });

  if (!allowed) return null;
  const current = editor === 'new' ? undefined : editor;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate({ form: new FormData(event.currentTarget), id: current?.id });
  }

  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">{t('visitor_history.watchlist')}</h2>
        <Button variant="outline" disabled={save.isPending} onClick={() => {
          setEditor('new');
          save.reset();
        }}>{t('visitor_history.add')}</Button>
      </div>
      {editor && (
        <form key={current?.id ?? 'new'} className="space-y-3" onSubmit={submit}>
          <FormField label={t('visitors.name')}>
            <Input name="name" defaultValue={current?.name ?? ''} maxLength={80} />
          </FormField>
          <FormField label={t('visitors.plate')}>
            <Input name="plate" defaultValue={current?.vehicle_plate ?? ''} maxLength={20} />
          </FormField>
          <FormField label={t('visitor_history.reason')} required>
            <Textarea name="reason" defaultValue={current?.reason ?? ''} required maxLength={500} />
          </FormField>
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" name="active" defaultChecked={current?.is_active ?? true} />
            {t('visitor_history.active')}
          </label>
          {save.error && <Alert variant="danger">{t(toAppError(save.error).messageKey)}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={save.isPending}>{t('common.save')}</Button>
            <Button variant="outline" disabled={save.isPending} onClick={() => setEditor(undefined)}>{t('common.cancel')}</Button>
          </div>
        </form>
      )}
      {entries.error && <Alert variant="danger">{t(toAppError(entries.error).messageKey)}</Alert>}
      {entries.isPending && <p role="status">{t('common.loading')}</p>}
      {entries.data?.length === 0 && <p>{t('visitor_history.no_entries')}</p>}
      <ul className="divide-y divide-divider">
        {entries.data?.map((entry) => (
          <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
            <div className="min-w-0 break-words">
              <p className="font-semibold">{[entry.name, entry.vehicle_plate].filter(Boolean).join(' · ')}</p>
              <p className="text-sm">{entry.reason}</p>
              <p className="text-sm text-text-muted">{t(entry.is_active ? 'visitor_history.active' : 'visitor_history.inactive')}</p>
            </div>
            <Button variant="outline" disabled={save.isPending} onClick={() => {
              setEditor(entry);
              save.reset();
            }}>{t('common.edit')}</Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
