import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useDeferredValue, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { z } from '@/lib/zod';
import { Package, UserPlus } from '@/components/icons';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/useAuth';
import { ActionTile } from '@/features/security-attendance/SecurityActions';
import { AppError, toAppError } from '@/lib/errors';
import { hasRole } from '@/lib/permissions';
import { createWalkIn, recordCourier, searchVisitorDestinations, uploadVisitorPhoto } from './visitorWalkInApi';

const visitorTypes = ['guest', 'family', 'courier', 'ride_hailing', 'worker', 'other'] as const;
const schema = z.object({
  name: z.string().trim().min(2).max(80),
  purpose: z.string().trim().min(1).max(200),
  plate: z.string().trim().max(20),
  type: z.enum(visitorTypes),
});
const selectClass = 'sp-field min-h-14';
type Destination = Awaited<ReturnType<typeof searchVisitorDestinations>>[number];
type VisitInput = { form: FormData; destination: Destination } | { type: 'courier' | 'ride_hailing'; destination: Destination };

export function NewGateVisitorPage({ quick }: { quick: boolean }) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const estateId = claims?.estate_id ?? '';
  const permitted = hasRole(claims, 'security');
  const [search, setSearch] = useState('');
  const [destination, setDestination] = useState<Destination>();
  const photoUpload = useRef<{ file: File; path: string } | null>(null);
  const deferredSearch = useDeferredValue(search.trim());
  const shouldSearch = Boolean(permitted && estateId && !destination && deferredSearch.length >= 2);
  const results = useQuery({
    queryKey: ['visitor-destinations', estateId, session?.user.id, deferredSearch],
    queryFn: ({ signal }) => searchVisitorDestinations(deferredSearch, signal),
    enabled: shouldSearch,
  });
  const submitVisitor = useMutation({
    mutationFn: async (input: VisitInput) => {
      const unitId = input.destination.unit_id;
      if ('type' in input) return recordCourier(unitId, input.type);
      const result = schema.safeParse(Object.fromEntries(input.form));
      if (!result.success) throw new AppError('INVALID_VISITOR', 'visitor_walk_in.invalid_details');

      const photo = input.form.get('photo');
      if (photo instanceof File && photo.size > 0 && photoUpload.current?.file !== photo) {
        photoUpload.current = { file: photo, path: await uploadVisitorPhoto(estateId, photo) };
      }
      return createWalkIn({
        p_unit_id: unitId,
        p_name: result.data.name,
        p_purpose: result.data.purpose,
        p_type: result.data.type,
        p_plate: result.data.plate || undefined,
        p_photo_path: photo instanceof File && photo.size > 0 ? photoUpload.current?.path : undefined,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['visitor-requests', estateId] });
      void queryClient.invalidateQueries({ queryKey: ['visitors-inside', estateId] });
      void navigate({ to: '/security/tamu' });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!destination || submitVisitor.isPending) return;
    submitVisitor.mutate({ form: new FormData(event.currentTarget), destination });
  }

  return (
    <section className="mx-auto max-w-2xl space-y-4">
      <PageHeader title={t(quick ? 'visitor_walk_in.quick_title' : 'visitor_walk_in.new')} backTo="/security/tamu" />
      {permitted ? (
        <form onSubmit={submit}>
          <fieldset disabled={submitVisitor.isPending} className="min-w-0 space-y-4">
            <FormField label={t('visitors.house')} required>
              <Input type="search" autoComplete="off" value={search}
                onChange={(event) => { setSearch(event.target.value); setDestination(undefined); }}
                placeholder={t('visitor_walk_in.house_example')} className="min-h-14" />
            </FormField>
            {shouldSearch && !results.isError && (
              results.isPending || search.trim() !== deferredSearch
                ? <p role="status">{t('common.loading')}</p>
                : results.data?.length ? (
                  <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {results.data.map((unit) => (
                      <li key={unit.unit_id}>
                        <Button type="button" variant="outline" className="min-h-14 w-full" onClick={() => {
                          setDestination(unit);
                          setSearch(unit.label);
                        }}>{unit.label}</Button>
                      </li>
                    ))}
                  </ul>
                ) : <p role="status">{t('visitor_walk_in.no_destinations')}</p>
            )}
            {results.error && <Alert variant="danger">{t(toAppError(results.error).messageKey)}</Alert>}
            {submitVisitor.error && <Alert variant="danger">{t(toAppError(submitVisitor.error).messageKey)}</Alert>}
            {quick ? (
              <div className="flex flex-wrap gap-2">
                {(['courier', 'ride_hailing'] as const).map((type) => (
                  <Button key={type} type="button" disabled={!destination || submitVisitor.isPending}
                    className="min-h-14" onClick={() => {
                      if (destination) submitVisitor.mutate({ type, destination });
                    }}>
                    {destination
                      ? t('visitor_walk_in.quick_for', { type: t(`visitors.types.${type}`), unit: destination.label })
                      : t(`visitors.types.${type}`)}
                  </Button>
                ))}
              </div>
            ) : (
              <>
                <FormField label={t('visitors.name')} required>
                  <Input name="name" required minLength={2} maxLength={80} className="min-h-14" />
                </FormField>
                <FormField label={t('visitors.type')} required>
                  <select name="type" className={selectClass}>
                    {visitorTypes.map((type) => <option key={type} value={type}>{t(`visitors.types.${type}`)}</option>)}
                  </select>
                </FormField>
                <FormField label={t('visitor_walk_in.purpose')} required>
                  <Textarea name="purpose" required maxLength={200} />
                </FormField>
                <FormField label={t('visitors.plate')}>
                  <Input name="plate" maxLength={20} className="min-h-14" />
                </FormField>
                <FormField label={t('visitor_walk_in.photo')} hint={t('visitor_walk_in.photo_hint')}>
                  <Input name="photo" type="file" accept="image/jpeg,image/webp" className="min-h-14" />
                </FormField>
                <Button type="submit" className="min-h-14 w-full" loading={submitVisitor.isPending} disabled={!destination}>
                  {t('visitor_walk_in.request_approval')}
                </Button>
              </>
            )}
          </fieldset>
        </form>
      ) : <Alert variant="danger">{t('errors.forbidden')}</Alert>}
      {permitted && (
        <ActionTile to="/security/tamu/baru" search={quick ? {} : { mode: 'kurir' }} icon={quick ? UserPlus : Package}>
          {t(quick ? 'visitor_walk_in.new' : 'visitor_walk_in.quick_title')}
        </ActionTile>
      )}
    </section>
  );
}
