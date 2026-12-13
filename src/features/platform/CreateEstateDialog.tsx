import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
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
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { checkEstateSlug, type SlugCheck } from '@/lib/tenant';
import { createPlatformEstate, platformEstatesKey, type CreatedEstate } from './api';
import { platformErrorKey, toPlatformError } from './errors';
import { estateHomeUrl } from './links';

const TIMEZONES = [
  { value: 'Asia/Jakarta', labelKey: 'platform.tz_wib' },
  { value: 'Asia/Makassar', labelKey: 'platform.tz_wita' },
  { value: 'Asia/Jayapura', labelKey: 'platform.tz_wit' },
] as const;

const SLUG_ERROR_CODES = new Set([
  'platform.invalid_slug',
  'platform.slug_reserved',
  'platform.slug_taken',
]);

const FIELD_IDS = { slug: 'create-estate-slug', name: 'create-estate-name', city: 'create-estate-city' };

function slugMessageKey(check: SlugCheck): string | null {
  switch (check) {
    case 'empty':
      return 'platform.slug_empty';
    case 'length':
      return 'platform.slug_length';
    case 'invalid':
      return 'platform.slug_invalid';
    case 'reserved':
      return 'platform.slug_reserved';
    case 'ok':
      return null;
  }
}

/**
 * Creates an estate (platform_create_estate), then offers to invite its first Admin Sistem straight away.
 * Render it only while open: closing unmounts it, which also resets the form and returns focus to the trigger.
 */
export function CreateEstateDialog({
  onClose,
  onInviteRequested,
}: {
  onClose: () => void;
  onInviteRequested: (estate: CreatedEstate) => void;
}) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [slug, setSlug] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [timezone, setTimezone] = useState<string>(TIMEZONES[0].value);
  const [submitted, setSubmitted] = useState(false);
  const [created, setCreated] = useState<CreatedEstate | null>(null);
  const inviteButton = useRef<HTMLButtonElement>(null);

  const create = useMutation({
    mutationFn: createPlatformEstate,
    onSuccess: async (estate) => {
      setCreated(estate);
      await client.invalidateQueries({ queryKey: platformEstatesKey });
    },
  });

  useEffect(() => {
    // The submit button disappears with the form; move focus to the next sensible action.
    if (created) inviteButton.current?.focus();
  }, [created]);

  const slugCheck = checkEstateSlug(slug);
  const slugKey = slugMessageKey(slugCheck);
  const trimmedName = name.trim();
  const nameInvalid = trimmedName.length < 2 || trimmedName.length > 120;
  const cityInvalid = city.trim().length > 80;

  const failure = create.isError ? toPlatformError(create.error) : null;
  const slugFromServer = failure && SLUG_ERROR_CODES.has(failure.code) ? failure : null;

  const slugError = slugFromServer
    ? t(platformErrorKey(slugFromServer.code))
    : slugKey && (submitted || slug.length > 0)
      ? t(slugKey, { slug: slug.trim() })
      : undefined;
  const nameError = submitted && nameInvalid ? t('platform.name_invalid') : undefined;
  const cityError = submitted && cityInvalid ? t('platform.city_invalid') : undefined;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    create.reset();
    const firstInvalid = slugKey
      ? FIELD_IDS.slug
      : nameInvalid
        ? FIELD_IDS.name
        : cityInvalid
          ? FIELD_IDS.city
          : null;
    if (firstInvalid) {
      document.getElementById(firstInvalid)?.focus();
      return;
    }
    create.mutate({ slug: slug.trim(), name: trimmedName, city: city.trim(), timezone });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !create.isPending) onClose();
      }}
    >
      <DialogContent>
        {created ? (
          <>
            <DialogHeader>
              <DialogTitle>{t('platform.created_title', { name: created.name })}</DialogTitle>
              <DialogDescription role="status">
                {t('platform.created_body', { url: estateHomeUrl(created.slug) })}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                {t('platform.later')}
              </Button>
              <Button ref={inviteButton} onClick={() => onInviteRequested(created)}>
                {t('platform.invite_now')}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <DialogHeader className="mb-0">
              <DialogTitle>{t('platform.create_title')}</DialogTitle>
              <DialogDescription>{t('platform.create_desc')}</DialogDescription>
            </DialogHeader>

            {failure && !slugFromServer ? (
              <Alert variant="danger" role="alert">
                {t(platformErrorKey(failure.code))}
              </Alert>
            ) : null}

            <FormField
              id={FIELD_IDS.slug}
              label={t('platform.slug')}
              required
              hint={t('platform.slug_hint', { url: estateHomeUrl(slug.trim() || 'slug') })}
              error={slugError}
            >
              <Input
                name="slug"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={60}
                value={slug}
                onChange={(event) => {
                  create.reset();
                  setSlug(event.target.value.toLowerCase());
                }}
              />
            </FormField>

            <FormField id={FIELD_IDS.name} label={t('platform.name')} required error={nameError}>
              <Input
                name="name"
                autoComplete="off"
                maxLength={120}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </FormField>

            <FormField id={FIELD_IDS.city} label={t('platform.city')} error={cityError}>
              <Input
                name="city"
                autoComplete="off"
                maxLength={120}
                value={city}
                onChange={(event) => setCity(event.target.value)}
              />
            </FormField>

            <FormField label={t('platform.timezone')} required>
              <select
                name="timezone"
                className="sp-field"
                value={timezone}
                onChange={(event) => setTimezone(event.target.value)}
              >
                {TIMEZONES.map((zone) => (
                  <option key={zone.value} value={zone.value}>
                    {t(zone.labelKey)}
                  </option>
                ))}
              </select>
            </FormField>

            <DialogFooter>
              <Button variant="outline" onClick={onClose} disabled={create.isPending}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" loading={create.isPending}>
                {t('platform.create_submit')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
