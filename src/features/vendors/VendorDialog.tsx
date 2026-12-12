import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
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
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { MutationError } from '@/features/maintenance/MutationError';
import { vendorCategories, vendorStatuses } from './constants';
import type { Vendor, VendorDraft } from './api';

export function VendorDialog({
  vendor,
  saving,
  error,
  onSave,
  onClose,
}: {
  vendor: Vendor | null;
  saving: boolean;
  error: unknown;
  onSave: (draft: VendorDraft) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [invalidName, setInvalidName] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? '').trim();
    const name = read('name');
    setInvalidName(!name);
    if (!name) return;
    onSave({
      name,
      category: vendorCategories.find((value) => value === read('category')) ?? 'other',
      status: vendorStatuses.find((value) => value === read('status')) ?? 'active',
      contact_name: read('contact') || null,
      phone: read('phone') || null,
      email: read('email') || null,
      address: read('address') || null,
      notes: read('notes') || null,
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t(vendor ? 'vendors.edit' : 'vendors.add')}</DialogTitle>
          <DialogDescription>{t('vendors.form_hint')}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit} noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              label={t('vendors.name')}
              required
              error={invalidName ? t('vendors.name_required') : undefined}
            >
              <Input name="name" defaultValue={vendor?.name} maxLength={120} />
            </FormField>
            <FormField label={t('vendors.category')} required>
              <select className="sp-field" name="category" defaultValue={vendor?.category ?? 'other'}>
                {vendorCategories.map((value) => (
                  <option key={value} value={value}>{t(`vendors.categories.${value}`)}</option>
                ))}
              </select>
            </FormField>
            <FormField label={t('vendors.contact_name')}>
              <Input name="contact" defaultValue={vendor?.contact_name ?? ''} maxLength={120} />
            </FormField>
            <FormField label={t('vendors.phone')}>
              <Input name="phone" type="tel" inputMode="tel" defaultValue={vendor?.phone ?? ''} maxLength={30} />
            </FormField>
            <FormField label={t('vendors.email')}>
              <Input name="email" type="email" defaultValue={vendor?.email ?? ''} maxLength={200} />
            </FormField>
            <FormField label={t('vendors.status')} required>
              <select className="sp-field" name="status" defaultValue={vendor?.status ?? 'active'}>
                {vendorStatuses.map((value) => (
                  <option key={value} value={value}>{t(`status.vendor.${value}`)}</option>
                ))}
              </select>
            </FormField>
          </div>
          <FormField label={t('vendors.address')}>
            <Input name="address" defaultValue={vendor?.address ?? ''} maxLength={300} />
          </FormField>
          <FormField label={t('vendors.notes')}>
            <Textarea name="notes" defaultValue={vendor?.notes ?? ''} maxLength={1000} />
          </FormField>
          <MutationError error={error} />
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" loading={saving}>{t('common.save')}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
