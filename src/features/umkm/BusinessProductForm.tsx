import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { formatRupiahInput, parseRupiahInput } from '@/lib/money';
import type { BusinessPhoto, Product, ProductFields } from './api';
import { SingleBusinessPhoto } from './BusinessMediaForm';

/** Keeps digits only and shows them with thousands separators as the resident types (15000 becomes 15.000). */
function groupThousands(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 15);
  return digits ? formatRupiahInput(Number.parseInt(digits, 10)) : '';
}

export function BusinessProductForm({
  product,
  pending,
  failed,
  onSave,
}: {
  product: Product | null;
  pending: boolean;
  failed: boolean;
  onSave: (fields: ProductFields, photo: BusinessPhoto) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(product?.name ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [price, setPrice] = useState(formatRupiahInput(product?.price));
  const [starting, setStarting] = useState(product?.price_is_starting ?? false);
  const [available, setAvailable] = useState(product?.is_available ?? true);
  const [photo, setPhoto] = useState<BusinessPhoto>(product?.photo_path ?? null);
  const [submitted, setSubmitted] = useState(false);
  const amount = parseRupiahInput(price);
  const invalidPrice = (Boolean(price.trim()) || starting) && amount === null;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (pending || invalidPrice || !name.trim()) return;
    onSave(
      {
        name: name.trim(),
        description: description.trim() || null,
        price: amount,
        price_is_starting: starting,
        is_available: available,
      },
      photo,
    );
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      {failed && <Alert variant="danger" title={t('umkm.save_failed')} />}
      <fieldset className="space-y-4" disabled={pending}>
        <FormField
          label={t('umkm.product_name')}
          required
          error={submitted && !name.trim() ? t('umkm.product_name_required') : undefined}
        >
          <Input
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={100}
          />
        </FormField>
        <FormField label={t('umkm.product_description')} hint={t('umkm.product_description_hint')}>
          <Textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={500}
            rows={3}
          />
        </FormField>
        <FormField
          label={t('umkm.product_price')}
          error={submitted && invalidPrice ? t('umkm.invalid_price') : undefined}
        >
          <Input
            inputMode="numeric"
            value={price}
            onChange={(event) => setPrice(groupThousands(event.target.value))}
            maxLength={28}
          />
        </FormField>
        <label className="flex min-h-[44px] items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            checked={starting}
            onChange={(event) => setStarting(event.target.checked)}
            className="sp-focus h-5 w-5 accent-action"
          />
          {t('umkm.price_is_starting')}
        </label>
        <label className="flex min-h-[44px] items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            checked={available}
            onChange={(event) => setAvailable(event.target.checked)}
            className="sp-focus h-5 w-5 accent-action"
          />
          {t('umkm.available')}
        </label>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-semibold">{t('umkm.product_photo')}</legend>
          <SingleBusinessPhoto
            value={photo}
            onChange={setPhoto}
            alt={t('umkm.product_photo_alt', { name })}
          />
        </fieldset>
      </fieldset>
      <Button type="submit" disabled={pending}>
        {t(pending ? 'common.loading' : 'common.save')}
      </Button>
    </form>
  );
}
