import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { getAiCheckSettings, setAiCheckSettings } from '@/features/billing/aiProofApi';
import { toAppError } from '@/lib/errors';

export function AiCheckSettingsPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const settingsQuery = useQuery({ queryKey: ['ai-check', 'settings'], queryFn: getAiCheckSettings });

  const [enabledDraft, setEnabledDraft] = useState<boolean | null>(null);
  const [modelDraft, setModelDraft] = useState<string | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const settings = settingsQuery.data;
  const enabled = enabledDraft ?? settings?.enabled ?? false;
  const model = modelDraft ?? settings?.model ?? '';
  const keyReady = Boolean(settings?.has_key) || apiKey.trim().length > 0;

  async function save(input: { enabled: boolean; model: string; apiKey?: string }, message: string) {
    setSaving(true);
    try {
      await setAiCheckSettings(input);
      toast.success(message);
      setApiKey('');
      setEnabledDraft(null);
      setModelDraft(null);
      await queryClient.invalidateQueries({ queryKey: ['ai-check'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const typed = apiKey.trim();
    void save(
      { enabled, model: model.trim(), apiKey: typed ? typed : undefined },
      t('aiCheck.settings.saved'),
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('aiCheck.settings.title')}
        subtitle={t('aiCheck.settings.subtitle')}
      />

      <Alert variant="warning" title={t('aiCheck.settings.warnTitle')}>
        {t('aiCheck.settings.warnBody')}
      </Alert>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('aiCheck.settings.card')}</CardTitle>
        </CardHeader>
        <CardContent>
          {settingsQuery.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : settingsQuery.isError ? (
            <Alert variant="danger">{t('aiCheck.settings.loadError')}</Alert>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="flex items-center justify-between gap-4">
                <label htmlFor="ai-enabled" className="text-base font-medium text-text">
                  {t('aiCheck.settings.enable')}
                </label>
                <Switch
                  id="ai-enabled"
                  aria-label={t('aiCheck.settings.enable')}
                  checked={enabled}
                  disabled={!keyReady}
                  onCheckedChange={setEnabledDraft}
                />
              </div>
              {!keyReady ? (
                <p className="text-sm text-text-muted">{t('aiCheck.settings.needKey')}</p>
              ) : null}

              <FormField
                label={t('aiCheck.settings.keyLabel')}
                hint={
                  settings?.has_key
                    ? t('aiCheck.settings.keyHintKeep')
                    : t('aiCheck.settings.keyHintNew')
                }
              >
                <Input
                  type="password"
                  autoComplete="off"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                />
              </FormField>
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-text-muted">
                  {settings?.has_key
                    ? t('aiCheck.settings.installed', { hint: settings.key_hint ?? '' })
                    : t('aiCheck.settings.noKey')}
                </p>
                {settings?.has_key ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmRemove(true)}>
                    {t('aiCheck.settings.remove')}
                  </Button>
                ) : null}
              </div>

              <FormField label={t('aiCheck.settings.modelLabel')} hint={t('aiCheck.settings.modelHint')}>
                <Input value={model} onChange={(e) => setModelDraft(e.target.value)} />
              </FormField>

              <Button type="submit" loading={saving} disabled={model.trim().length === 0}>
                {t('aiCheck.settings.save')}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title={t('aiCheck.settings.removeTitle')}
        description={t('aiCheck.settings.removeBody')}
        confirmLabel={t('aiCheck.settings.removeConfirm')}
        variant="destructive"
        loading={saving}
        onConfirm={() => {
          void save({ enabled: false, model: model.trim() || (settings?.model ?? ''), apiKey: '' }, t('aiCheck.settings.keyRemoved')).then(
            () => setConfirmRemove(false),
          );
        }}
      />
    </div>
  );
}
