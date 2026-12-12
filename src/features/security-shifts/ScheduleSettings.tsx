import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { toAppError } from '@/lib/errors';
import { saveSecurityPost, saveShiftTemplate, type SecurityPost, type ShiftTemplate } from './api';

type Editor =
  | { kind: 'post'; post?: SecurityPost }
  | { kind: 'template'; template?: ShiftTemplate };

export function ScheduleSettings({
  estateId,
  posts,
  templates,
  onSaved,
}: {
  estateId: string;
  posts: SecurityPost[];
  templates: ShiftTemplate[];
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [editor, setEditor] = useState<Editor>();
  const complete = () => {
    setEditor(undefined);
    onSaved();
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">{t('securitySchedule.posts')}</h2>
          <Button variant="outline" onClick={() => setEditor({ kind: 'post' })}>
            {t('securitySchedule.addPost')}
          </Button>
        </div>
        {editor?.kind === 'post' ? (
          <PostEditor
            key={editor.post?.id ?? 'new-post'}
            estateId={estateId}
            post={editor.post}
            onSaved={complete}
            onCancel={() => setEditor(undefined)}
          />
        ) : posts.length ? (
          <ul className="mt-3 divide-y divide-divider">
            {posts.map((post) => (
              <li key={post.id} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="break-words font-semibold">{post.name}</p>
                  <p className="break-words text-sm text-text-muted">
                    {post.phone || t('securitySchedule.noPhone')}
                    {' · '}{t(post.is_active ? 'securitySchedule.active' : 'securitySchedule.inactive')}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  onClick={() => setEditor({ kind: 'post', post })}
                  aria-label={t('securitySchedule.editNamed', { name: post.name })}
                >
                  {t('common.edit')}
                </Button>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-text-muted">{t('securitySchedule.noPosts')}</p>}
      </Card>
      <Card className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold">{t('securitySchedule.templates')}</h2>
          <Button variant="outline" onClick={() => setEditor({ kind: 'template' })}>
            {t('securitySchedule.addTemplate')}
          </Button>
        </div>
        {editor?.kind === 'template' ? (
          <TemplateEditor
            key={editor.template?.id ?? 'new-template'}
            estateId={estateId}
            template={editor.template}
            nextSortOrder={Math.max(0, ...templates.map((template) => template.sort_order)) + 1}
            onSaved={complete}
            onCancel={() => setEditor(undefined)}
          />
        ) : templates.length ? (
          <ul className="mt-3 divide-y divide-divider">
            {templates.map((template) => (
              <li key={template.id} className="flex items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <p className="break-words font-semibold">{template.name}</p>
                  <p className="text-sm text-text-muted">
                    {template.start_time.slice(0, 5)}–{template.end_time.slice(0, 5)}
                    {' · '}{t(template.is_active ? 'securitySchedule.active' : 'securitySchedule.inactive')}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  onClick={() => setEditor({ kind: 'template', template })}
                  aria-label={t('securitySchedule.editNamed', { name: template.name })}
                >
                  {t('common.edit')}
                </Button>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-text-muted">{t('securitySchedule.noTemplates')}</p>}
      </Card>
    </div>
  );
}

type FormProps = {
  estateId: string;
  onSaved: () => void;
  onCancel: () => void;
};

function PostEditor({ estateId, post, onSaved, onCancel }: FormProps & { post?: SecurityPost }) {
  const { t } = useTranslation();
  const [invalid, setInvalid] = useState(false);
  const mutation = useMutation({
    mutationFn: (values: Parameters<typeof saveSecurityPost>[2]) => saveSecurityPost(estateId, post?.id, values),
    onSuccess: onSaved,
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name')).trim();
    setInvalid(!name);
    if (!name) return;
    const latitude = form.get('lat');
    const longitude = form.get('lng');
    mutation.mutate({
      name,
      phone: String(form.get('phone')).trim() || null,
      lat: latitude === '' ? null : Number(latitude),
      lng: longitude === '' ? null : Number(longitude),
      is_active: form.has('active'),
    });
  }

  return (
    <form className="mt-4 space-y-4" onSubmit={submit} aria-label={t('securitySchedule.post')}>
      {mutation.error && <Alert variant="danger">{t(toAppError(mutation.error).messageKey)}</Alert>}
      <FormField label={t('securitySchedule.name')} error={invalid ? t('securitySchedule.invalidName') : undefined} required>
        <Input name="name" defaultValue={post?.name} required />
      </FormField>
      <FormField label={t('securitySchedule.phone')}>
        <Input name="phone" type="tel" defaultValue={post?.phone ?? ''} />
      </FormField>
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label={t('securitySchedule.latitude')}>
          <Input name="lat" type="number" step="any" min={-90} max={90} defaultValue={post?.lat ?? ''} />
        </FormField>
        <FormField label={t('securitySchedule.longitude')}>
          <Input name="lng" type="number" step="any" min={-180} max={180} defaultValue={post?.lng ?? ''} />
        </FormField>
      </div>
      <SettingsActions active={post?.is_active ?? true} pending={mutation.isPending} onCancel={onCancel} />
    </form>
  );
}

function TemplateEditor({
  estateId,
  template,
  nextSortOrder,
  onSaved,
  onCancel,
}: FormProps & { template?: ShiftTemplate; nextSortOrder: number }) {
  const { t } = useTranslation();
  const [invalid, setInvalid] = useState<'name' | 'time'>();
  const mutation = useMutation({
    mutationFn: (values: Parameters<typeof saveShiftTemplate>[2]) => saveShiftTemplate(estateId, template?.id, values),
    onSuccess: onSaved,
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get('name')).trim();
    const startTime = String(form.get('start'));
    const endTime = String(form.get('end'));
    const invalidField = !name ? 'name' : startTime === endTime ? 'time' : undefined;
    setInvalid(invalidField);
    if (invalidField) return;
    mutation.mutate({
      name,
      start_time: startTime,
      end_time: endTime,
      is_active: form.has('active'),
      sort_order: template?.sort_order ?? nextSortOrder,
    });
  }

  return (
    <form className="mt-4 space-y-4" onSubmit={submit} aria-label={t('securitySchedule.template')}>
      {mutation.error && <Alert variant="danger">{t(toAppError(mutation.error).messageKey)}</Alert>}
      <FormField label={t('securitySchedule.name')} error={invalid === 'name' ? t('securitySchedule.invalidName') : undefined} required>
        <Input name="name" defaultValue={template?.name} required />
      </FormField>
      <FormField label={t('securitySchedule.start')} required>
        <Input name="start" type="time" defaultValue={template?.start_time.slice(0, 5)} required />
      </FormField>
      <FormField
        label={t('securitySchedule.end')}
        hint={t('securitySchedule.overnight')}
        error={invalid === 'time' ? t('securitySchedule.invalidTime') : undefined}
        required
      >
        <Input name="end" type="time" defaultValue={template?.end_time.slice(0, 5)} required />
      </FormField>
      <SettingsActions active={template?.is_active ?? true} pending={mutation.isPending} onCancel={onCancel} />
    </form>
  );
}

function SettingsActions({ active, pending, onCancel }: { active: boolean; pending: boolean; onCancel: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input className="focus-ring h-5 w-5 accent-action" type="checkbox" name="active" defaultChecked={active} />
        {t('securitySchedule.active')}
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={pending}>{t('common.save')}</Button>
        <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>{t('common.cancel')}</Button>
      </div>
    </>
  );
}
