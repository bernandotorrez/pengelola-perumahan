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
import {
  isLocalNetworkHost, parseStreamInput, streamSourceUrl, type StreamError, type StreamField,
} from './stream';

type FormErrors = Partial<Record<keyof CameraDraft, string>>;

const selectClass = 'sp-field';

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
  const [streamMode, setStreamMode] = useState(camera?.stream_mode ?? '');
  const [streamHost, setStreamHost] = useState(camera?.stream_host ?? '');
  const [streamPort, setStreamPort] = useState(camera?.stream_port ? String(camera.stream_port) : '');
  const [streamPath, setStreamPath] = useState(camera?.stream_path ?? '');
  const [gatewayKind, setGatewayKind] = useState(camera?.stream_gateway ?? 'go2rtc');
  const [streamName, setStreamName] = useState(camera?.stream_name ?? '');
  const parsedStream = parseStreamInput({
    mode: streamMode, host: streamHost, port: streamPort, path: streamPath, gateway: gatewayKind, name: streamName,
  });
  const streamPreview = parsedStream.ok ? streamSourceUrl(parsedStream.value) : null;
  // An embedded page that is really an HLS playlist is kept as HLS; say so instead of surprising the admin.
  const becomesHls = parsedStream.ok && streamMode === 'embed' && parsedStream.value.stream_mode === 'hls';
  const streamIsLocal = Boolean(streamPreview) && isLocalNetworkHost(
    (() => {
      try {
        return new URL(streamPreview ?? '').hostname;
      } catch {
        return '';
      }
    })(),
  );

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
    const stream = parseStreamInput({
      mode: value('stream_mode'), host: value('stream_host'), port: value('stream_port'), path: value('stream_path'),
      gateway: value('stream_gateway'), name: value('stream_name'),
    });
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
    if (!stream.ok) {
      const messages: Record<StreamError, string> = {
        mode: t('cctv.error_stream_mode'),
        hls_path: t('cctv.error_stream_hls_path'),
        gateway: t('cctv.error_stream_gateway'),
        name: t('cctv.error_stream_name'),
        name_required: t('cctv.error_stream_name_required'),
        https_only: t('cctv.error_stream_https'),
        host: t('cctv.error_stream_host'),
        host_required: t('cctv.error_stream_host_required'),
        port: t('cctv.error_stream_port'),
        path: t('cctv.error_stream_path'),
      };
      for (const [field, code] of Object.entries(stream.errors)) {
        nextErrors[field as StreamField] = messages[code];
      }
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      const firstError = Object.keys(nextErrors)[0];
      if (firstError) {
        const control = event.currentTarget.elements.namedItem(firstError);
        if (control instanceof HTMLElement) control.focus();
      }
      return;
    }
    if (!stream.ok) return;
    onSave({
      ...stream.value,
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
        <fieldset className="space-y-3 rounded-xl border border-divider p-3">
          <legend className="px-1 text-sm font-semibold">{t('cctv.stream_title')}</legend>
          <FormField label={t('cctv.stream_mode')} error={errors.stream_mode}>
            <select
              className={selectClass}
              name="stream_mode"
              value={streamMode}
              onChange={(event) => setStreamMode(event.target.value)}
            >
              <option value="">{t('cctv.stream_mode_none')}</option>
              <option value="embed">{t('cctv.stream_mode_embed')}</option>
              <option value="hls">{t('cctv.stream_mode_hls')}</option>
              <option value="gateway">{t('cctv.stream_mode_gateway')}</option>
            </select>
          </FormField>
          {streamMode === '' && <p className="text-sm text-text-muted">{t('cctv.stream_none_hint')}</p>}
          {streamMode === 'embed' && <p className="text-sm text-text-muted">{t('cctv.stream_embed_hint')}</p>}
          {streamMode === 'hls' && <p className="text-sm text-text-muted">{t('cctv.stream_hls_hint')}</p>}
          {streamMode === 'gateway' && <p className="text-sm text-text-muted">{t('cctv.stream_gateway_hint')}</p>}
          {streamMode !== '' && (
            <>
              {streamMode === 'gateway' && (
                <FormField label={t('cctv.stream_gateway_kind')} error={errors.stream_gateway}>
                  <select
                    className={selectClass}
                    name="stream_gateway"
                    value={gatewayKind}
                    onChange={(event) => setGatewayKind(event.target.value)}
                  >
                    <option value="go2rtc">go2rtc</option>
                    <option value="mediamtx">MediaMTX</option>
                  </select>
                </FormField>
              )}
              <FormField
                label={t(streamMode === 'gateway' ? 'cctv.stream_gateway_host' : streamMode === 'hls' ? 'cctv.stream_hls_host' : 'cctv.stream_host')}
                error={errors.stream_host}
                hint={t('cctv.stream_host_hint')}
              >
                <Input
                  name="stream_host"
                  autoComplete="off"
                  inputMode="url"
                  placeholder={streamMode === 'gateway' ? 'gateway.contoh.id' : streamMode === 'hls' ? 'siaran.contoh.id' : 'cctv.contoh.id'}
                  value={streamHost}
                  onChange={(event) => setStreamHost(event.target.value)}
                />
              </FormField>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[8rem_minmax(0,1fr)]">
                <FormField label={t('cctv.stream_port')} error={errors.stream_port}>
                  <Input
                    name="stream_port"
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder={streamMode === 'gateway' ? '1984' : '443'}
                    value={streamPort}
                    onChange={(event) => setStreamPort(event.target.value)}
                  />
                </FormField>
                {streamMode !== 'gateway' ? (
                  <FormField
                    label={t(streamMode === 'hls' ? 'cctv.stream_hls_path' : 'cctv.stream_path')}
                    error={errors.stream_path}
                    hint={t(streamMode === 'hls' ? 'cctv.stream_hls_path_hint' : 'cctv.stream_path_hint')}
                  >
                    <Input
                      name="stream_path"
                      autoComplete="off"
                      placeholder={streamMode === 'hls' ? '/streams/kamera.m3u8' : '/embed.html'}
                      value={streamPath}
                      onChange={(event) => setStreamPath(event.target.value)}
                    />
                  </FormField>
                ) : (
                  <FormField label={t('cctv.stream_name')} error={errors.stream_name} hint={t('cctv.stream_name_hint')}>
                    <Input
                      name="stream_name"
                      autoComplete="off"
                      placeholder="gerbang_utama"
                      value={streamName}
                      onChange={(event) => setStreamName(event.target.value)}
                    />
                  </FormField>
                )}
              </div>
              {streamPreview && (
                <p className="break-all text-sm" data-testid="stream-preview">
                  <span className="text-text-muted">{t('cctv.stream_preview')}: </span>
                  {streamPreview}
                </p>
              )}
              {becomesHls && <Alert variant="info" title={t('cctv.stream_becomes_hls')} />}
              {streamIsLocal && <Alert variant="warning" title={t('cctv.stream_local_warning')} />}
            </>
          )}
        </fieldset>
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
