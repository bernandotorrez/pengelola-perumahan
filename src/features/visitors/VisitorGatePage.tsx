import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, Users } from '@/components/icons';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/useAuth';
import { ActionTile } from '@/features/security-attendance/SecurityActions';
import { AppError, toAppError } from '@/lib/errors';
import { hasRole } from '@/lib/permissions';
import { checkInVisitor, checkOutVisitor, previewVisitorEntry } from './visitorGateApi';
import { VisitorQrCamera } from './VisitorQrCamera';
import { readVisitorQrToken } from './visitorQrToken';

export function VisitorGatePage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const [scanning, setScanning] = useState(false);
  const [notice, setNotice] = useState('');
  const queryClient = useQueryClient();
  const lookup = useMutation({
    mutationFn: async (value: string) => {
      const token = /^[0-9]{6}$/.test(value.trim()) ? value.trim() : readVisitorQrToken(value, window.location.origin);
      if (!token) throw new AppError('INVALID_QR', 'visitor_gate.invalid_code');
      return { token, entry: await previewVisitorEntry(token) };
    },
    gcTime: 0,
  });
  const { mutate: lookUp } = lookup;
  const onRead = useCallback((value: string) => {
    setNotice('');
    setScanning(false);
    lookUp(value);
  }, [lookUp]);
  const record = useMutation({
    mutationFn: async ({ token, entry }: NonNullable<typeof lookup.data>) => {
      if (entry.action === 'check_out' && entry.log_id) await checkOutVisitor(entry.log_id);
      else await checkInVisitor(token, entry.pass_id);
    },
    gcTime: 0,
    onSuccess: (_, result) => {
      setNotice(t(result.entry.action === 'check_out' ? 'visitor_gate.out_recorded' : 'visitor_gate.in_recorded'));
      lookup.reset();
      void queryClient.invalidateQueries({ queryKey: ['visitors-inside', claims?.estate_id] });
    },
  });

  function manual(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const value = String(new FormData(form).get('code') ?? '');
    form.reset();
    record.reset();
    onRead(value);
  }

  const error = record.error ?? lookup.error;
  const entry = lookup.data?.entry;

  return (
    <div className="space-y-4">
      <PageHeader title={t('visitor_gate.scan')} backTo="/security" />
      {!hasRole(claims, 'security') ? <Alert variant="warning">{t('errors.forbidden')}</Alert> : (
        <>
          {notice && <Alert variant="success">{notice}</Alert>}
          <Button className="min-h-16 w-full gap-3 text-lg" disabled={record.isPending} onClick={() => {
            lookup.reset();
            record.reset();
            setScanning(!scanning);
          }}>
            <Camera className="size-6" aria-hidden="true" />
            {t(scanning ? 'visitor_gate.stop_camera' : 'visitor_gate.start_camera')}
          </Button>
          {scanning && <VisitorQrCamera onRead={onRead} />}
          <form onSubmit={manual} className="space-y-3 rounded-2xl border border-divider p-4">
            <FormField label={t('visitor_gate.code')} hint={t('visitor_gate.code_hint')} required>
              <Input inputMode="numeric" name="code" autoComplete="off" spellCheck={false} maxLength={512} required />
            </FormField>
            <Button type="submit" variant="outline" className="min-h-14 w-full" loading={lookup.isPending} disabled={record.isPending}>
              {t('visitor_gate.lookup')}
            </Button>
          </form>
          {error && <Alert variant="danger">{t(toAppError(error).messageKey)}</Alert>}
          {entry && lookup.data && (
            <Card className="space-y-3">
              <h2 className="break-words text-lg font-bold">{entry.visitor_name}</h2>
              <p>{t('visitor_gate.destination', { unit: entry.unit_label })}</p>
              {entry.host_name && <p>{t('visitor_gate.host', { name: entry.host_name })}</p>}
              {entry.purpose && <p className="break-words">{entry.purpose}</p>}
              {entry.watchlist_warning && <Alert variant="warning" title={t('visitor_gate.watchlist')}>
                {entry.watchlist_warning}
              </Alert>}
              <Button className="min-h-14 w-full" loading={record.isPending}
                onClick={() => lookup.data && record.mutate(lookup.data)}>
                {t(entry.action === 'check_out' ? 'visitor_gate.check_out' : 'visitor_gate.allow_entry')}
              </Button>
            </Card>
          )}
          <ActionTile to="/security/tamu" icon={Users}>
            {t('visitor_gate.inside')}
          </ActionTile>
        </>
      )}
    </div>
  );
}
