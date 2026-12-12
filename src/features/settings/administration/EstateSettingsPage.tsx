import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/useAuth';
import { VotingRightsSettings } from './VotingRightsSettings';
import { readEstateContact, saveEstateContact, type EstateContact } from './api';

export function EstateSettingsPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const client = useQueryClient();
  const estateId = claims?.estate_id ?? '';
  const contact = useQuery({
    queryKey: ['estate-contact', estateId],
    enabled: Boolean(estateId),
    queryFn: () => readEstateContact(estateId),
  });
  const mutation = useMutation({
    mutationFn: saveEstateContact,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['estate-contact', estateId] });
      void client.invalidateQueries({ queryKey: ['estate-settings', estateId] });
      toast.success(t('roles.settings_saved'));
    },
  });

  return (
    <div className="space-y-4">
      <PageHeader title={t('roles.settings')} />
      <Button asChild variant="outline">
        <Link to="/admin/pengaturan/peran">{t('roles.title')}</Link>
      </Button>
      <Card className="max-w-lg">
        {contact.isPending ? (
          <p role="status">{t('common.loading')}</p>
        ) : contact.data ? (
          <EstateContactForm
            key={estateId}
            initial={contact.data}
            onSave={mutation.mutate}
            saving={mutation.isPending}
            failed={mutation.isError}
          />
        ) : (
          <Button variant="outline" onClick={() => void contact.refetch()}>
            {t('common.retry')}
          </Button>
        )}
      </Card>
      {estateId && <VotingRightsSettings estateId={estateId} />}
    </div>
  );
}

function EstateContactForm({
  initial,
  onSave,
  saving,
  failed,
}: {
  initial: EstateContact;
  onSave: (contact: EstateContact) => void;
  saving: boolean;
  failed: boolean;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(initial);
  const [invalidName, setInvalidName] = useState(false);
  const [invalidPhone, setInvalidPhone] = useState(false);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = draft.name.trim();
    const phone = draft.phone.trim().replace(/[\s()-]/g, '');
    const nameError = name.length < 2 || name.length > 120;
    const phoneError = Boolean(phone) && !/^\+?\d{3,15}$/.test(phone);
    setInvalidName(nameError);
    setInvalidPhone(phoneError);
    if (!nameError && !phoneError) onSave({ ...draft, name, phone });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {failed && <Alert title={t('roles.settings_failed')} variant="danger" />}
      <FormField
        label={t('roles.estate_name')}
        required
        error={invalidName ? t('roles.invalid_name') : undefined}
      >
        <Input
          name="estate_name"
          value={draft.name}
          maxLength={120}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
      </FormField>
      <FormField label={t('roles.address')}>
        <Input
          name="address"
          autoComplete="street-address"
          value={draft.address}
          onChange={(event) => setDraft({ ...draft, address: event.target.value })}
        />
      </FormField>
      <FormField label={t('roles.city')}>
        <Input
          name="city"
          autoComplete="address-level2"
          value={draft.city}
          onChange={(event) => setDraft({ ...draft, city: event.target.value })}
        />
      </FormField>
      <FormField
        label={t('roles.post_phone')}
        error={invalidPhone ? t('roles.invalid_post_phone') : undefined}
      >
        <Input
          name="security_post_phone"
          type="tel"
          autoComplete="tel"
          value={draft.phone}
          onChange={(event) => setDraft({ ...draft, phone: event.target.value })}
        />
      </FormField>
      <Button type="submit" loading={saving} loadingText={t('common.saving')}>
        {t('common.save')}
      </Button>
    </form>
  );
}
