import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Textarea } from '@/components/ui/textarea';
import { listVendorRatings, rateVendor } from '@/features/vendors/api';
import { useOperationsAccess } from './access';
import type { Ticket } from './api';
import { MutationError } from './MutationError';

/** Board members rate the vendor once the ticket they worked on is done (BR16.3). */
export function TicketRatingPanel({ ticket }: { ticket: Ticket }) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { estateId, userId, scope, canRate } = useOperationsAccess();
  const vendorId = ticket.vendor_id;
  const ratings = useQuery({
    queryKey: ['vendors', estateId, vendorId, 'ratings', ...scope],
    queryFn: () => listVendorRatings(estateId, vendorId ?? ''),
    enabled: Boolean(estateId && vendorId && ticket.status === 'done' && canRate),
  });
  const mine = ratings.data?.find((item) => item.ticket_id === ticket.id && item.rated_by === userId);
  const [rating, setRating] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (form: FormData) =>
      rateVendor(vendorId ?? '', ticket.id, Number(rating ?? mine?.rating ?? 0), String(form.get('comment') ?? '')),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['vendors', estateId] });
      toast.success(t('vendors.rating_saved'));
    },
  });

  if (!vendorId || ticket.status !== 'done' || !canRate) return null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate(new FormData(event.currentTarget));
  }

  return (
    <Card className="space-y-3">
      <CardTitle>{t('vendors.rate_title')}</CardTitle>
      <form className="space-y-3" onSubmit={submit}>
        <FormField label={t('vendors.rating_label')} required>
          <select
            className="sp-field"
            value={rating ?? String(mine?.rating ?? '')}
            onChange={(event) => setRating(event.target.value)}
            required
          >
            <option value="" disabled>{t('vendors.choose_rating')}</option>
            {[5, 4, 3, 2, 1].map((value) => (
              <option key={value} value={value}>{t('vendors.rating_option', { count: value })}</option>
            ))}
          </select>
        </FormField>
        <FormField label={t('vendors.rating_comment')}>
          <Textarea key={mine?.id ?? 'new'} name="comment" defaultValue={mine?.comment ?? ''} maxLength={1000} />
        </FormField>
        <MutationError error={save.error} />
        <Button type="submit" loading={save.isPending} disabled={!(rating ?? mine?.rating)}>
          {t(mine ? 'vendors.update_rating' : 'vendors.save_rating')}
        </Button>
      </form>
    </Card>
  );
}
