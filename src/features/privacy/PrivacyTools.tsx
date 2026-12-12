import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { Download, FileText, ShieldAlert, Trash2 } from '@/components/icons';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { PasswordInput } from '@/components/ui/password-input';
import { useAuth } from '@/features/auth/useAuth';
import {
  buildMyDataPdf,
  deleteErrorMessageKey,
  deleteMyAccount,
  exportErrorMessageKey,
  exportFileName,
  requestMyDataExport,
  saveBlobDownload,
  saveJsonDownload,
} from './api';

const CONSEQUENCES = [
  'consequence_login',
  'consequence_personal',
  'consequence_family',
  'consequence_finance',
  'consequence_history',
  'consequence_irreversible',
] as const;

export function PrivacyTools() {
  return (
    <>
      <DownloadDataCard />
      <DeleteAccountCard />
    </>
  );
}

function DownloadDataCard() {
  const { t } = useTranslation();
  const download = useMutation({
    mutationFn: async () => saveJsonDownload(await requestMyDataExport(), exportFileName()),
    onSuccess: () => toast.success(t('privacy_tools.download_done')),
  });
  const downloadPdf = useMutation({
    mutationFn: async () => saveBlobDownload(await buildMyDataPdf(), exportFileName(new Date(), 'pdf')),
    onSuccess: () => toast.success(t('privacy_tools.download_pdf_done')),
  });
  const failure = download.isError ? download.error : downloadPdf.isError ? downloadPdf.error : null;
  const busy = download.isPending || downloadPdf.isPending;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('privacy_tools.download_title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-text-muted">{t('privacy_tools.download_description')}</p>
        {failure ? <Alert variant="danger" title={t(exportErrorMessageKey(failure))} /> : null}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            loading={download.isPending}
            loadingText={t('privacy_tools.downloading')}
            disabled={busy && !download.isPending}
            onClick={() => {
              downloadPdf.reset();
              download.mutate();
            }}
          >
            <Download className="size-4" aria-hidden="true" />
            {t('privacy_tools.download_button')}
          </Button>
          <Button
            variant="outline"
            loading={downloadPdf.isPending}
            loadingText={t('privacy_tools.downloading_pdf')}
            disabled={busy && !downloadPdf.isPending}
            onClick={() => {
              download.reset();
              downloadPdf.mutate();
            }}
          >
            <FileText className="size-4" aria-hidden="true" />
            {t('privacy_tools.download_pdf_button')}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function DeleteAccountCard() {
  const { t } = useTranslation();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [missingPassword, setMissingPassword] = useState(false);

  const remove = useMutation({
    mutationFn: (value: string) => deleteMyAccount(value),
    onSuccess: async () => {
      toast.success(t('privacy_tools.delete_done'));
      await signOut().catch(() => undefined);
      client.clear();
      await navigate({ to: '/masuk', replace: true });
    },
  });

  function changeOpen(next: boolean) {
    if (remove.isPending) return;
    setOpen(next);
    if (!next) {
      setPassword('');
      setMissingPassword(false);
      remove.reset();
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!password) {
      setMissingPassword(true);
      return;
    }
    setMissingPassword(false);
    remove.mutate(password);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('privacy_tools.delete_title')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <p className="text-sm text-text-muted">{t('privacy_tools.delete_description')}</p>
        <Button ref={triggerRef} variant="destructive" onClick={() => setOpen(true)}>
          <Trash2 className="size-4" aria-hidden="true" />
          {t('privacy_tools.delete_button')}
        </Button>
      </CardContent>
      <Dialog open={open} onOpenChange={changeOpen}>
        <DialogContent
          onCloseAutoFocus={(event) => {
            // The dialog is opened from state, not a Radix trigger, so return focus ourselves (WCAG 2.4.3).
            event.preventDefault();
            triggerRef.current?.focus();
          }}
        >
          <form onSubmit={submit} noValidate>
            <DialogHeader>
              <DialogTitle>{t('privacy_tools.delete_dialog_title')}</DialogTitle>
              <DialogDescription>{t('privacy_tools.delete_dialog_intro')}</DialogDescription>
            </DialogHeader>
            <ul className="mb-4 space-y-2 text-sm text-text">
              {CONSEQUENCES.map((key) => (
                <li key={key} className="flex items-start gap-2">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0 text-danger-text" aria-hidden="true" />
                  <span>{t(`privacy_tools.${key}`)}</span>
                </li>
              ))}
            </ul>
            <FormField
              label={t('privacy_tools.password_label')}
              required
              hint={t('privacy_tools.password_hint')}
              error={missingPassword ? t('privacy_tools.password_required') : undefined}
            >
              <PasswordInput
                name="password"
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </FormField>
            {remove.isError ? (
              <Alert variant="danger" className="mt-4">
                {t(deleteErrorMessageKey(remove.error))}
              </Alert>
            ) : null}
            <DialogFooter>
              <Button variant="outline" disabled={remove.isPending} onClick={() => changeOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" variant="destructive" loading={remove.isPending}>
                {t('privacy_tools.confirm_delete')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
