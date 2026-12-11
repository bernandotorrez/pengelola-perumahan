import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { createVisitorPass, listVisitorUnits } from './api';
import { VisitorQr } from './VisitorQr';

const visitorTypes = ['guest', 'family', 'courier', 'ride_hailing', 'worker', 'other'] as const;
const timezone = 'Asia/Jakarta';
const formSchema = z.object({
  unitId: z.uuid(),
  name: z.string().trim().min(2).max(80),
  type: z.enum(visitorTypes),
  phone: z.string().trim().max(30),
  plate: z.string().trim().max(20),
  purpose: z.string().trim().max(200),
  validFrom: z.string().min(1),
  validUntil: z.string().min(1),
});

const selectClass = 'focus-ring min-h-[44px] w-full rounded-[10px] border border-border-control bg-surface px-3 py-2 text-base text-text';

export function NewVisitorPassPage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const queryClient = useQueryClient();
  const requestId = useRef<string | null>(null);
  const submitting = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [card, setCard] = useState<Awaited<ReturnType<typeof createVisitorPass>>>();
  const [visitDate] = useState(() => formatInTimeZone(new Date(), timezone, 'yyyy-MM-dd'));
  const estateId = claims?.estate_id ?? '';
  const occupiedUnitIds = claims?.occupied_unit_ids ?? [];
  const viewerId = session?.user.id;

  const units = useQuery({
    queryKey: ['visitor-units', estateId, viewerId, occupiedUnitIds],
    queryFn: () => listVisitorUnits(estateId, occupiedUnitIds),
    enabled: Boolean(estateId && viewerId && occupiedUnitIds.length),
  });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    setError('');
    const data = new FormData(event.currentTarget);
    const result = formSchema.safeParse(Object.fromEntries(data));
    if (!result.success) {
      setError(t('visitors.invalid_details'));
      return;
    }

    const input = result.data;
    const from = fromZonedTime(input.validFrom, timezone);
    const until = fromZonedTime(input.validUntil, timezone);
    const duration = until.getTime() - from.getTime();
    if (!Number.isFinite(duration) || duration <= 0 || duration > 7 * 24 * 60 * 60 * 1000 || until <= new Date()) {
      setError(t('visitors.invalid_window'));
      return;
    }

    submitting.current = true;
    setSaving(true);
    requestId.current ??= crypto.randomUUID();

    try {
      setCard(await createVisitorPass({
        p_unit_id: input.unitId,
        p_visitor_name: input.name,
        p_type: input.type,
        p_valid_from: from.toISOString(),
        p_valid_until: until.toISOString(),
        p_phone: input.phone,
        p_plate: input.plate,
        p_purpose: input.purpose,
        p_multi_entry: data.has('multiEntry'),
        p_client_request_id: requestId.current,
      }));
      void queryClient.invalidateQueries({ queryKey: ['visitor-passes', estateId, viewerId] });
    } catch (failure) {
      setError(t(toAppError(failure).messageKey));
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  const cardUrl = card ? new URL(card.url, window.location.origin).href : undefined;
  const whatsappUrl = cardUrl ? new URL('https://wa.me/') : undefined;
  if (whatsappUrl && cardUrl) {
    whatsappUrl.searchParams.set('text', t('visitors.whatsapp_text', { url: cardUrl }));
  }

  return (
    <section className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={t('visitors.new')} backTo="/tamu" />
      {cardUrl && whatsappUrl && card ? (
        <Card>
          <CardContent className="space-y-5 pt-6 text-center">
            <h2 role="status" className="text-xl font-bold">{t('visitors.created')}</h2>
            <VisitorQr url={cardUrl} download />
            <div className="flex flex-wrap justify-center gap-3">
              <Button asChild>
                <a href={whatsappUrl.href} target="_blank" rel="noopener noreferrer">{t('visitors.whatsapp')}</a>
              </Button>
              <Button asChild variant="outline">
                <Link to="/g/$token" params={{ token: card.token }}>{t('visitors.open_card')}</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : !occupiedUnitIds.length ? (
        <Alert variant="info">{t('visitors.no_units')}</Alert>
      ) : units.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : units.isError ? (
        <Alert variant="danger" action={
          <Button variant="outline" onClick={() => void units.refetch()}>{t('visitors.retry')}</Button>
        }>
          {t('visitors.load_error')}
        </Alert>
      ) : units.data.length === 0 ? (
        <Alert variant="info">{t('visitors.no_units')}</Alert>
      ) : (
        <form onSubmit={(event) => void submit(event)} onChange={() => { requestId.current = null; }}>
          <fieldset disabled={saving} className="min-w-0 space-y-4">
            <FormField label={t('visitors.house')} required>
              <select name="unitId" required className={selectClass}>
                {units.data.map((unit) => <option key={unit.id} value={unit.id}>{unit.label}</option>)}
              </select>
            </FormField>
            <FormField label={t('visitors.name')} required>
              <Input name="name" minLength={2} maxLength={80} required />
            </FormField>
            <FormField label={t('visitors.type')} required>
              <select name="type" required className={selectClass}>
                {visitorTypes.map((type) => <option key={type} value={type}>{t(`visitors.types.${type}`)}</option>)}
              </select>
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t('visitors.phone')}>
                <Input type="tel" name="phone" maxLength={30} />
              </FormField>
              <FormField label={t('visitors.plate')}>
                <Input name="plate" maxLength={20} />
              </FormField>
            </div>
            <FormField label={t('visitors.purpose')}>
              <Input name="purpose" maxLength={200} />
            </FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t('visitors.from')} required>
                <Input type="datetime-local" name="validFrom" defaultValue={`${visitDate}T00:00`} required />
              </FormField>
              <FormField label={t('visitors.until')} required>
                <Input type="datetime-local" name="validUntil" defaultValue={`${visitDate}T23:59`} required />
              </FormField>
            </div>
            <label className="flex min-h-11 items-center gap-3 text-text">
              <input type="checkbox" name="multiEntry" className="focus-ring size-5" />
              {t('visitors.multi_entry')}
            </label>
            {error ? <Alert variant="danger">{error}</Alert> : null}
            <Button type="submit" loading={saving}>{t('visitors.create')}</Button>
          </fieldset>
        </form>
      )}
    </section>
  );
}
