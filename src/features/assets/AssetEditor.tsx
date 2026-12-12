import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FileUpload } from '@/components/ui/file-upload';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Textarea } from '@/components/ui/textarea';
import { AssetPhotos } from './AssetPresentation';
import { assetPhotoMaxBytes, assetPhotoMimeTypes, assetSelectClass, type Asset, type AssetDraft, type listAssetContacts } from './api';

export const assetConditions = ['good', 'fair', 'damaged', 'lost'] as const;

export function AssetEditor({ asset, contacts, saving, failed, onSave, onClose }: {
  asset: Asset | null;
  contacts: Awaited<ReturnType<typeof listAssetContacts>>;
  saving: boolean;
  failed: boolean;
  onSave: (draft: AssetDraft, files: File[]) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<Asset['kind']>(asset?.kind ?? 'item');
  const [condition, setCondition] = useState<Asset['condition']>(asset?.condition ?? 'good');
  const [fee, setFee] = useState<number | null>(asset?.rental_fee ?? 0);
  const [deposit, setDeposit] = useState<number | null>(asset?.deposit ?? 0);
  const [photos, setPhotos] = useState(asset?.photo_paths ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [invalidName, setInvalidName] = useState(false);
  const uploadSlots = Math.max(0, 5 - photos.length);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? '').trim();
    const name = read('name');
    setInvalidName(!name);
    if (!name) return;

    onSave({
      name,
      kind,
      category: read('category') || null,
      description: read('description') || null,
      photo_paths: photos,
      total_quantity: kind === 'space' ? 1 : Number(read('quantity')),
      condition,
      storage_location: read('storage') || null,
      is_borrowable: form.has('borrowable'),
      requires_approval: form.has('approval'),
      max_days: Number(read('maxDays')),
      rental_fee: fee ?? 0,
      deposit: deposit ?? 0,
      pic_user_id: read('pic') || null,
      is_active: form.has('active'),
    }, files);
  }

  return (
    <Card className="max-w-3xl space-y-4">
      <CardTitle>{t(asset ? 'assets.edit' : 'assets.add')}</CardTitle>
      <form className="space-y-4" onSubmit={submit}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label={t('assets.name')} required error={invalidName ? t('assets.name_required') : undefined}>
            <Input name="name" defaultValue={asset?.name} maxLength={120} required />
          </FormField>
          <FormField label={t('assets.category')}>
            <Input name="category" defaultValue={asset?.category ?? ''} maxLength={120} />
          </FormField>
          <FormField label={t('assets.kind')} required>
            <select className={assetSelectClass} value={kind} onChange={(event) => setKind(event.target.value === 'space' ? 'space' : 'item')}>
              <option value="item">{t('assets.kinds.item')}</option>
              <option value="space">{t('assets.kinds.space')}</option>
            </select>
          </FormField>
          <FormField label={t('assets.quantity')} required>
            <Input key={kind} name="quantity" type="number" defaultValue={kind === 'space' ? 1 : (asset?.total_quantity ?? 1)}
              min={1} max={2147483647} disabled={kind === 'space'} required />
          </FormField>
          <FormField label={t('assets.condition')} required>
            <select className={assetSelectClass} value={condition} onChange={(event) => {
              const next = assetConditions.find((value) => value === event.target.value);
              if (next) setCondition(next);
            }}>
              {assetConditions.map((value) => <option key={value} value={value}>{t(`assets.conditions.${value}`)}</option>)}
            </select>
          </FormField>
          <FormField label={t('assets.storage')}>
            <Input name="storage" defaultValue={asset?.storage_location ?? ''} maxLength={160} />
          </FormField>
          <FormField label={t('assets.pic')}>
            <select className={assetSelectClass} name="pic" defaultValue={asset?.pic_user_id ?? ''}>
              <option value="">{t('assets.no_pic')}</option>
              {contacts.map(({ id, full_name }) => <option key={id} value={id}>{full_name}</option>)}
            </select>
          </FormField>
          <FormField label={t('assets.max_duration')} required hint={t('assets.max_duration_hint')}>
            <Input name="maxDays" type="number" defaultValue={asset?.max_days ?? 3} min={1} max={30} required />
          </FormField>
          <FormField label={t('assets.rental_fee')}>
            <MoneyInput value={fee} onValueChange={setFee} />
          </FormField>
          <FormField label={t('assets.deposit')}>
            <MoneyInput value={deposit} onValueChange={setDeposit} />
          </FormField>
        </div>
        <FormField label={t('assets.description')}>
          <Textarea name="description" defaultValue={asset?.description ?? ''} maxLength={1000} />
        </FormField>
        <fieldset className="space-y-1">
          <legend className="font-semibold">{t('assets.rules')}</legend>
          <label className="flex min-h-[44px] items-center gap-3">
            <input className="focus-ring h-4 w-4 accent-action" type="checkbox" name="borrowable" defaultChecked={asset?.is_borrowable ?? true} />
            {t('assets.borrowable')}
          </label>
          <label className="flex min-h-[44px] items-center gap-3">
            <input className="focus-ring h-4 w-4 accent-action" type="checkbox" name="approval" defaultChecked={asset?.requires_approval ?? true} />
            {t('assets.approval_required')}
          </label>
          <label className="flex min-h-[44px] items-center gap-3">
            <input className="focus-ring h-4 w-4 accent-action" type="checkbox" name="active" defaultChecked={asset?.is_active ?? true} />
            {t('assets.active')}
          </label>
        </fieldset>
        <fieldset className="space-y-3">
          <legend className="font-semibold">{t('assets.photos')}</legend>
          {asset && photos.length > 0 && (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {photos.map((path, index) => (
                <li key={path} className="space-y-1">
                  <AssetPhotos paths={[path]} name={asset.name} />
                  <Button type="button" variant="outline" onClick={() => setPhotos((previous) => previous.filter((value) => value !== path))}>
                    {t('assets.remove_photo', { index: index + 1 })}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {uploadSlots > 0 && (
            <FileUpload accept={assetPhotoMimeTypes} maxBytes={assetPhotoMaxBytes} maxFiles={uploadSlots} value={files} onChange={setFiles} capture />
          )}
        </fieldset>
        {failed && <Alert variant="danger" title={t('assets.save_error')} />}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={saving}>{t('common.save')}</Button>
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>{t('common.cancel')}</Button>
        </div>
      </form>
    </Card>
  );
}
