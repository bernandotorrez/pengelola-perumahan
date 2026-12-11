import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { DialogFooter } from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { CameraBlock, CameraDraft, ManagedCamera } from './api';
import { safeCameraUrl } from './hik-connect';

type FormErrors = Partial<Record<keyof CameraDraft, string>>;

const selectClass = 'focus-ring min-h-[44px] w-full rounded-[10px] border border-border-control bg-surface px-3 py-2 text-base text-text';

export function CameraForm({
  camera,
  blocks,
  saving,
  failed,
  onCancel,
  onSave,
}: {
  camera: ManagedCamera | null;
  blocks: CameraBlock[];
  saving: boolean;
  failed: boolean;
  onCancel: () => void;
  onSave: (draft: CameraDraft) => void;
}) {
  const { t } = useTranslation();
  const [errors, setErrors] = useState<FormErrors>({});

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: keyof CameraDraft) => String(form.get(key) ?? '').trim();
    const name = value('name');
    const channelText = value('channel_no');
    const channel = channelText ? Number(channelText) : null;
    const sortOrder = Number(value('sort_order'));
    const appLink = safeCameraUrl(value('app_link'), true);
    const webLink = safeCameraUrl(value('web_link'));
    const nextErrors: FormErrors = {};

    if (!name) nextErrors.name = t('cctv.error_name');
    if (channel !== null && (!Number.isInteger(channel) || channel < 1 || channel > 32767)) {
      nextErrors.channel_no = t('cctv.error_channel');
    }
    if (!Number.isInteger(sortOrder) || sortOrder < -32768 || sortOrder > 32767) {
      nextErrors.sort_order = t('cctv.error_order');
    }
    if (value('app_link') && !appLink) nextErrors.app_link = t('cctv.error_app_link');
    if (value('web_link') && !webLink) nextErrors.web_link = t('cctv.error_web_link');

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const firstError = Object.keys(nextErrors)[0];
      if (firstError) {
        const control = event.currentTarget.elements.namedItem(firstError);
        if (control instanceof HTMLElement) control.focus();
      }
      return;
    }
    onSave({
      name,
      location_text: value('location_text') || null,
      block_id: value('block_id') || null,
      visibility: value('visibility') === 'public' ? 'public' : 'internal',
      device_serial: value('device_serial') || null,
      channel_no: channel,
      app_link: appLink,
      web_link: webLink,
      sort_order: sortOrder,
      is_active: form.get('is_active') === 'on',
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {failed && <Alert title={t('cctv.save_error')} variant="danger" />}
      <fieldset disabled={saving} className="space-y-4">
        <FormField label={t('cctv.name')} required error={errors.name}>
          <Input name="name" required defaultValue={camera?.name} />
        </FormField>
        <FormField label={t('cctv.location')}>
          <Input name="location_text" defaultValue={camera?.location_text ?? ''} />
        </FormField>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label={t('cctv.block')}>
            <select className={selectClass} name="block_id" defaultValue={camera?.block_id ?? ''}>
              <option value="">{t('cctv.no_block')}</option>
              {blocks.map((block) => (
                <option key={block.id} value={block.id}>{block.name ?? block.code}</option>
              ))}
            </select>
          </FormField>
          <FormField label={t('cctv.visibility')}>
            <select className={selectClass} name="visibility" defaultValue={camera?.visibility ?? 'internal'}>
              <option value="internal">{t('cctv.internal')}</option>
              <option value="public">{t('cctv.public')}</option>
            </select>
          </FormField>
        </div>
        <FormField label={t('cctv.serial')} hint={t('cctv.serial_hint')}>
          <Input name="device_serial" autoComplete="off" defaultValue={camera?.device_serial ?? ''} />
        </FormField>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label={t('cctv.channel')} error={errors.channel_no}>
            <Input name="channel_no" type="number" min={1} max={32767} defaultValue={camera?.channel_no ?? ''} />
          </FormField>
          <FormField label={t('cctv.order')} error={errors.sort_order}>
            <Input name="sort_order" type="number" min={-32768} max={32767} defaultValue={camera?.sort_order ?? 0} />
          </FormField>
        </div>
        <FormField label={t('cctv.app_link')} error={errors.app_link} hint={t('cctv.app_link_hint')}>
          <Input name="app_link" type="url" autoComplete="off" defaultValue={camera?.app_link ?? ''} />
        </FormField>
        <FormField label={t('cctv.web_link')} error={errors.web_link} hint={t('cctv.web_link_hint')}>
          <Input name="web_link" type="url" autoComplete="off" defaultValue={camera?.web_link ?? ''} />
        </FormField>
        <Label className="flex min-h-[44px] w-fit cursor-pointer items-center gap-3">
          <Checkbox name="is_active" defaultChecked={camera?.is_active ?? true} />
          {t('cctv.active')}
        </Label>
      </fieldset>
      <DialogFooter>
        <Button variant="outline" onClick={onCancel} disabled={saving}>{t('common.cancel')}</Button>
        <Button type="submit" loading={saving} loadingText={t('common.saving')}>{t('common.save')}</Button>
      </DialogFooter>
    </form>
  );
}
