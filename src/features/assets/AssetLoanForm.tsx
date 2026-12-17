import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/useAuth';
import { formatRupiah } from '@/lib/format';
import { assetSelectClass, type Asset } from './api';
import { clampReturn, latestReturn } from './loanWindow';
import { listLoanEvents, requestLoan } from './loan-api';

export function AssetLoanForm({ asset, timezone }: { asset: Asset; timezone: string }) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [invalid, setInvalid] = useState('');
  const [fromValue, setFromValue] = useState('');
  const [untilValue, setUntilValue] = useState('');
  const [min] = useState(() => formatInTimeZone(Date.now() + 60_000, timezone, "yyyy-MM-dd'T'HH:mm"));

  const events = useQuery({
    queryKey: ['assets', asset.estate_id, 'events', session?.user.id, claims?.claims_version, claims?.aal],
    queryFn: () => listLoanEvents(asset.estate_id),
    enabled: Boolean(session),
  });
  // The return date can be at most `max_days` after the start; picking a start narrows the calendar of the return.
  const latest = latestReturn(fromValue, asset.max_days, timezone);
  const submitLoan = useMutation({
    mutationFn: requestLoan,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['assets', asset.estate_id] });
      void queryClient.invalidateQueries({ queryKey: ['bills'] });
      toast.success(t('assets.loan_sent'));
      void navigate({ to: '/aset/pinjaman' });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitLoan.isPending) return;
    submitLoan.reset();
    const form = new FormData(event.currentTarget);
    const from = fromZonedTime(String(form.get('from') ?? ''), timezone);
    const until = fromZonedTime(String(form.get('until') ?? ''), timezone);
    const purpose = String(form.get('purpose') ?? '').trim();
    const duration = until.getTime() - from.getTime();
    if (!purpose) {
      setInvalid(t('assets.purpose_required'));
      return;
    }
    if (!Number.isFinite(duration) || duration <= 0 || from.getTime() <= Date.now()) {
      setInvalid(t('assets.invalid_loan_dates'));
      return;
    }
    if (duration > asset.max_days * 86_400_000) {
      setInvalid(t('assets.max_loan_days_error', { count: asset.max_days }));
      return;
    }

    setInvalid('');
    submitLoan.mutate({
      p_asset_id: asset.id,
      p_quantity: Number(form.get('quantity')),
      p_start_at: from.toISOString(),
      p_end_at: until.toISOString(),
      p_purpose: purpose,
      p_event_id: String(form.get('event') ?? '') || undefined,
    });
  }

  let failure = invalid;
  if (submitLoan.isError) {
    const data = submitLoan.error;
    failure = t('assets.request_error');
    if (data && typeof data === 'object' && 'message' in data) {
      if (data.message === 'asset.unavailable' && 'details' in data && /^\d+$/.test(String(data.details))) {
        failure = t('assets.available_amount', { count: Number(data.details) });
      } else if (data.message === 'asset.max_days_exceeded') {
        failure = t('assets.max_loan_days_error', { count: asset.max_days });
      }
    }
  }

  return (
    <Card className="max-w-3xl space-y-4">
      <CardTitle>{t('assets.request_loan')}</CardTitle>
      <p className="text-sm text-text-muted">
        {asset.rental_fee
          ? t('assets.rental_bill_hint', { amount: formatRupiah(asset.rental_fee) })
          : t('assets.no_rental_fee')}
      </p>
      <form className="space-y-4" onSubmit={submit}>
        <FormField label={t('assets.loan_quantity')} required>
          <Input name="quantity" type="number" min={1} max={asset.total_quantity} defaultValue={1} required />
        </FormField>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
          <FormField label={t('assets.loan_start')} hint={timezone} required>
            <Input
              name="from"
              className="min-w-0"
              type="datetime-local"
              min={min}
              required
              value={fromValue}
              onChange={(event) => {
                const next = event.target.value;
                setFromValue(next);
                setUntilValue((current) => clampReturn(current, next, asset.max_days, timezone));
              }}
            />
          </FormField>
          <FormField
            label={t('assets.loan_end')}
            hint={
              latest
                ? t('assets.loan_end_limit', { count: asset.max_days, timezone })
                : t('assets.loan_end_pick_start', { count: asset.max_days, timezone })
            }
            required
          >
            <Input
              name="until"
              className="min-w-0"
              type="datetime-local"
              min={fromValue || min}
              max={latest || undefined}
              disabled={!fromValue}
              required
              value={untilValue}
              onChange={(event) => setUntilValue(clampReturn(event.target.value, fromValue, asset.max_days, timezone))}
            />
          </FormField>
        </div>
        <FormField label={t('assets.purpose')} required>
          <Textarea name="purpose" maxLength={500} rows={3} required />
        </FormField>
        {(events.isSuccess && events.data.length > 0) && (
          <FormField label={t('assets.related_event')}>
            <select className={assetSelectClass} name="event">
              <option value="">{t('assets.no_related_event')}</option>
              {events.data.map(({ id, title }) => <option value={id} key={id}>{title}</option>)}
            </select>
          </FormField>
        )}
        {events.isError && (
          <Alert variant="warning" title={t('assets.events_error')} action={
            <Button variant="outline" onClick={() => void events.refetch()}>{t('common.retry')}</Button>
          } />
        )}
        {failure && <Alert variant="danger" title={failure} />}
        <Button type="submit" loading={submitLoan.isPending}>{t('assets.send_loan')}</Button>
      </form>
    </Card>
  );
}
