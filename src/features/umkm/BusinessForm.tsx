import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatPhoneDisplay, normalizePhone } from '@/lib/phone';
import type { BusinessCategory, BusinessFields, ManagedBusiness } from './api';
import { BusinessCategorySelect } from './BusinessCategorySelect';

type BusinessFormProps = {
  business: ManagedBusiness | null;
  units: { id: string; label: string }[];
  pending: boolean;
  failed: boolean;
  onSave: (fields: BusinessFields, unitId: string) => void;
};

export function BusinessForm({ business, units, pending, failed, onSave }: BusinessFormProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(business?.name ?? '');
  const [category, setCategory] = useState<BusinessCategory | ''>(business?.category ?? '');
  const [description, setDescription] = useState(business?.description ?? '');
  const [phone, setPhone] = useState(formatPhoneDisplay(business?.whatsapp));
  const [instagram, setInstagram] = useState(business?.instagram ?? '');
  const [hours, setHours] = useState(business?.open_hours ?? '');
  const [delivers, setDelivers] = useState(business?.delivers ?? false);
  const [unitId, setUnitId] = useState(business?.unit_id ?? units[0]?.id ?? '');
  const [submitted, setSubmitted] = useState(false);
  const normalizedPhone = normalizePhone(phone);
  const handle = instagram.trim().replace(/^@/, '');
  const invalidHandle = Boolean(handle && !/^[a-z0-9_.]{1,30}$/i.test(handle));
  const invalidName = name.trim().length < 2;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (pending || !normalizedPhone || invalidHandle || invalidName || !category || !unitId) return;
    onSave(
      {
        name: name.trim(),
        category,
        description: description.trim() || null,
        whatsapp: normalizedPhone,
        instagram: handle || null,
        open_hours: hours.trim() || null,
        delivers,
      },
      unitId,
    );
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      {failed && <Alert title={t('umkm.save_failed')} variant="danger" />}
      <fieldset disabled={pending} className="space-y-4">
        {!business && units.length > 1 && (
          <FormField label={t('umkm.business_unit')} required>
            <select
              required
              value={unitId}
              onChange={(event) => setUnitId(event.target.value)}
              className="focus-ring min-h-[44px] w-full rounded-[10px] border border-border-control bg-surface px-3 py-2"
            >
              {units.map((unit) => (
                <option value={unit.id} key={unit.id}>
                  {unit.label}
                </option>
              ))}
            </select>
          </FormField>
        )}
        <FormField
          label={t('umkm.business_name')}
          required
          error={submitted && invalidName ? t('umkm.invalid_name') : undefined}
        >
          <Input
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
          />
        </FormField>
        <FormField label={t('umkm.category')} required>
          <BusinessCategorySelect
            required
            value={category}
            onCategoryChange={setCategory}
            emptyLabel={t('umkm.choose_category')}
          />
        </FormField>
        <FormField label={t('umkm.description')}>
          <Textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={1000}
            rows={3}
          />
        </FormField>
        <FormField
          label={t('umkm.whatsapp')}
          hint={t('umkm.whatsapp_hint')}
          required
          error={submitted && !normalizedPhone ? t('umkm.invalid_phone') : undefined}
        >
          <Input
            type="tel"
            required
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            maxLength={30}
          />
        </FormField>
        <FormField
          label={t('umkm.instagram')}
          hint={t('umkm.instagram_hint')}
          error={submitted && invalidHandle ? t('umkm.invalid_instagram') : undefined}
        >
          <Input
            value={instagram}
            onChange={(event) => setInstagram(event.target.value)}
            maxLength={31}
          />
        </FormField>
        <FormField label={t('umkm.open_hours')}>
          <Input value={hours} onChange={(event) => setHours(event.target.value)} maxLength={200} />
        </FormField>
        <label className="flex min-h-[44px] items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            checked={delivers}
            onChange={(event) => setDelivers(event.target.checked)}
            className="focus-ring h-5 w-5 accent-action"
          />
          {t('umkm.delivery_yes')}
        </label>
      </fieldset>
      <Button type="submit" disabled={pending || !unitId}>
        {t(pending ? 'common.loading' : business ? 'common.save' : 'umkm.save_draft')}
      </Button>
    </form>
  );
}
