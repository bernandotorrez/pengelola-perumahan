import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FileUpload } from '@/components/ui/file-upload';
import { PHOTO_MAX_BYTES, PHOTO_MIME_TYPES, type BusinessPhoto, type ManagedBusiness } from './api';
import { BusinessPhotoImage } from './BusinessDetails';

export function SingleBusinessPhoto({
  value,
  onChange,
  alt,
}: {
  value: BusinessPhoto;
  onChange: (photo: BusinessPhoto) => void;
  alt: string;
}) {
  const { t } = useTranslation();
  if (typeof value === 'string') {
    return (
      <div className="space-y-2">
        <BusinessPhotoImage
          path={value}
          alt={alt}
          className="h-24 w-24 rounded-[10px] border border-divider object-cover"
        />
        <Button type="button" variant="outline" onClick={() => onChange(null)}>
          {t('umkm.remove_photo')}
        </Button>
      </div>
    );
  }
  return (
    <FileUpload
      accept={PHOTO_MIME_TYPES}
      maxBytes={PHOTO_MAX_BYTES}
      maxFiles={1}
      value={value ? [value] : []}
      onChange={(files) => onChange(files[0] ?? null)}
    />
  );
}

export function BusinessMediaForm({
  business,
  pending,
  failed,
  onSave,
}: {
  business: ManagedBusiness;
  pending: boolean;
  failed: boolean;
  onSave: (logo: BusinessPhoto, photos: (string | File)[]) => void;
}) {
  const { t } = useTranslation();
  const [logo, setLogo] = useState<BusinessPhoto>(business.logo_path);
  const [existing, setExisting] = useState(business.photo_paths);
  const [incoming, setIncoming] = useState<File[]>([]);
  const maxIncoming = 5 - existing.length - (logo ? 1 : 0);
  const invalidCount = maxIncoming < incoming.length;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pending && !invalidCount) onSave(logo, [...existing, ...incoming]);
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      {failed && <Alert title={t('umkm.save_failed')} variant="danger" />}
      <fieldset className="space-y-4" disabled={pending}>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-semibold">{t('umkm.logo')}</legend>
          <SingleBusinessPhoto
            value={logo}
            onChange={setLogo}
            alt={t('umkm.logo_alt', { name: business.name })}
          />
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-semibold">{t('umkm.gallery')}</legend>
          {existing.length > 0 && (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {existing.map((path, index) => (
                <li key={`${path}-${index}`} className="space-y-2">
                  <BusinessPhotoImage
                    path={path}
                    alt={t('umkm.photo_alt', {
                      name: business.name,
                      index: index + 1,
                      total: existing.length,
                    })}
                    className="aspect-square w-full rounded-[10px] border border-divider object-cover"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    aria-label={t('umkm.remove_named_photo', { index: index + 1 })}
                    onClick={() =>
                      setExisting((photos) => photos.filter((_, item) => item !== index))
                    }
                  >
                    {t('common.delete')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {(maxIncoming > 0 || incoming.length > 0) && (
            <FileUpload
              accept={PHOTO_MIME_TYPES}
              maxBytes={PHOTO_MAX_BYTES}
              maxFiles={Math.max(0, maxIncoming)}
              value={incoming}
              onChange={setIncoming}
            />
          )}
        </fieldset>
      </fieldset>
      {invalidCount && <Alert variant="danger" title={t('umkm.photo_limit_error')} />}
      <Button type="submit" disabled={pending || invalidCount}>
        {t(pending ? 'common.loading' : 'common.save')}
      </Button>
    </form>
  );
}
