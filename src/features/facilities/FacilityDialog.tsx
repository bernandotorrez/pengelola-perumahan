import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FileUpload } from '@/components/ui/file-upload';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { assetPhotoMaxBytes, assetPhotoMimeTypes } from '@/features/assets/api';
import { toAppError } from '@/lib/errors';
import { facilityConditions, facilityTypes } from './constants';
import { PhotoGallery } from './PhotoGallery';
import type { Facility, FacilityDraft, listFacilityBlocks } from './api';

const MAX_PHOTOS = 5;

export function FacilityDialog({
  facility,
  blocks,
  saving,
  error,
  onSave,
  onClose,
}: {
  facility: Facility | null;
  blocks: Awaited<ReturnType<typeof listFacilityBlocks>>;
  saving: boolean;
  error: unknown;
  onSave: (draft: FacilityDraft, files: File[]) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [photos, setPhotos] = useState(facility?.photo_paths ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [invalidName, setInvalidName] = useState(false);
  const slots = Math.max(0, MAX_PHOTOS - photos.length);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (name: string) => String(form.get(name) ?? '').trim();
    const name = read('name');
    setInvalidName(!name);
    if (!name) return;
    const type = facilityTypes.find((value) => value === read('type')) ?? 'other';
    const condition = facilityConditions.find((value) => value === read('condition')) ?? 'good';
    onSave(
      {
        name,
        type,
        condition,
        block_id: read('block') || null,
        location_text: read('location') || null,
        notes: read('notes') || null,
        is_active: facility ? form.has('active') : true,
        photo_paths: photos,
      },
      files,
    );
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{t(facility ? 'facilities.edit' : 'facilities.add')}</DialogTitle>
          <DialogDescription>{t('facilities.form_hint')}</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={submit} noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              label={t('facilities.name')}
              required
              error={invalidName ? t('facilities.name_required') : undefined}
            >
              <Input name="name" defaultValue={facility?.name} maxLength={120} />
            </FormField>
            <FormField label={t('facilities.type')} required>
              <select className="sp-field" name="type" defaultValue={facility?.type ?? 'park'}>
                {facilityTypes.map((value) => (
                  <option key={value} value={value}>{t(`facilities.types.${value}`)}</option>
                ))}
              </select>
            </FormField>
            <FormField label={t('facilities.block')}>
              <select className="sp-field" name="block" defaultValue={facility?.block_id ?? ''}>
                <option value="">{t('facilities.no_block')}</option>
                {blocks.map(({ id, code }) => (
                  <option key={id} value={id}>{t('facilities.block_label', { code })}</option>
                ))}
              </select>
            </FormField>
            <FormField label={t('facilities.condition')} required>
              <select className="sp-field" name="condition" defaultValue={facility?.condition ?? 'good'}>
                {facilityConditions.map((value) => (
                  <option key={value} value={value}>{t(`status.facility.${value}`)}</option>
                ))}
              </select>
            </FormField>
          </div>
          <FormField label={t('facilities.location')} hint={t('facilities.location_hint')}>
            <Input name="location" defaultValue={facility?.location_text ?? ''} maxLength={200} />
          </FormField>
          <FormField label={t('facilities.notes')}>
            <Textarea name="notes" defaultValue={facility?.notes ?? ''} maxLength={1000} />
          </FormField>
          {facility && (
            <label className="flex min-h-[44px] items-center gap-3">
              <input
                className="sp-focus h-4 w-4 accent-action"
                type="checkbox"
                name="active"
                defaultChecked={facility.is_active}
              />
              {t('facilities.active')}
            </label>
          )}
          <fieldset className="space-y-3">
            <legend className="font-semibold">{t('facilities.photos')}</legend>
            {facility && photos.length > 0 && (
              <ul className="space-y-2">
                {photos.map((path, index) => (
                  <li key={path} className="space-y-1">
                    <PhotoGallery paths={[path]} label={facility.name} />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setPhotos((previous) => previous.filter((value) => value !== path))}
                    >
                      {t('facilities.remove_photo', { index: index + 1 })}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            {slots > 0 && (
              <FileUpload
                accept={assetPhotoMimeTypes}
                maxBytes={assetPhotoMaxBytes}
                maxFiles={slots}
                value={files}
                onChange={setFiles}
                capture
              />
            )}
          </fieldset>
          {error != null && <Alert variant="danger" title={t(toAppError(error).messageKey)} />}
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
