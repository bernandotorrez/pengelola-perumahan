import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FileUpload } from '@/components/ui/file-upload';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { listReportingUnits, reportCategories, submitReport } from './api';

const selectClass =
  'focus-ring min-h-11 w-full rounded-[10px] border border-border-control bg-surface px-3 text-text';

export function CreateReportPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const unitIds = claims?.occupied_unit_ids ?? [];
  const router = useNavigate();
  const client = useQueryClient();
  const [reportId] = useState(() => crypto.randomUUID());
  const [category, setCategory] = useState<(typeof reportCategories)[number]>('other');
  const [images, setImages] = useState<File[]>([]);
  const [publish, setPublish] = useState(false);
  const privateOnly = category === 'public_order' || category === 'noise';
  const homes = useQuery({
    queryKey: ['report-homes', estateId, unitIds],
    queryFn: () => listReportingUnits(estateId, unitIds),
    enabled: Boolean(estateId && unitIds.length),
  });

  const save = useMutation({
    mutationFn: (form: FormData) =>
      submitReport(
        estateId,
        {
          p_id: reportId,
          p_unit_id: String(form.get('unit') ?? ''),
          p_category: category,
          p_title: String(form.get('title') ?? ''),
          p_description: String(form.get('description') ?? ''),
          p_location: String(form.get('location') ?? ''),
          p_visibility: publish && !privateOnly ? 'public' : 'private',
        },
        images,
      ),
    onSuccess: (id) => {
      void client.invalidateQueries({ queryKey: ['reports', estateId] });
      void router({ to: '/lapor/$id', params: { id } });
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate(new FormData(event.currentTarget));
  }

  return (
    <div className="space-y-4">
      <PageHeader title={t('reports.create')} backTo="/lapor" />
      {!unitIds.length && <Alert variant="warning">{t('reports.no_home')}</Alert>}
      {unitIds.length > 0 && homes.isPending && <p role="status">{t('common.loading')}</p>}
      {homes.error && <Alert variant="danger">{t(toAppError(homes.error).messageKey)}</Alert>}
      {Boolean(homes.data?.length) && (
        <Card>
          <form className="max-w-2xl space-y-4" onSubmit={submit}>
            <fieldset className="min-w-0 space-y-4" disabled={save.isPending}>
              <FormField label={t('reports.home')} required>
                <select name="unit" className={selectClass} required>
                  {homes.data?.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.label}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label={t('reports.category')} required>
                <select
                  name="category"
                  className={selectClass}
                  value={category}
                  onChange={(event) => {
                    const next = reportCategories.find((value) => value === event.target.value);
                    if (next) setCategory(next);
                  }}
                  required
                >
                  {reportCategories.map((value) => (
                    <option key={value} value={value}>
                      {t(`reports.categories.${value}`)}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label={t('reports.subject')} required>
                <Input name="title" minLength={5} maxLength={120} required />
              </FormField>
              <FormField label={t('reports.description')} required>
                <Textarea name="description" maxLength={2000} required />
              </FormField>
              <FormField label={t('reports.location')}>
                <Input name="location" maxLength={200} />
              </FormField>
              <fieldset className="space-y-2">
                <legend className="mb-2 font-medium">{t('reports.photos')}</legend>
                <FileUpload
                  accept={['image/jpeg', 'image/png', 'image/webp']}
                  maxBytes={24 * 1024 * 1024}
                  maxFiles={5}
                  value={images}
                  onChange={setImages}
                  capture
                />
              </fieldset>
              <FormField
                label={t('reports.visibility')}
                hint={t(privateOnly ? 'reports.private_only' : 'reports.visibility_hint')}
              >
                <select
                  className={selectClass}
                  value={publish && !privateOnly ? 'public' : 'private'}
                  disabled={privateOnly}
                  onChange={(event) => setPublish(event.target.value === 'public')}
                >
                  <option value="private">{t('reports.private')}</option>
                  <option value="public">{t('reports.public')}</option>
                </select>
              </FormField>
            </fieldset>
            {save.error && <Alert variant="danger">{t(toAppError(save.error).messageKey)}</Alert>}
            <Button type="submit" loading={save.isPending}>
              {t('reports.send')}
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}
