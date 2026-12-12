import { useNavigate } from '@tanstack/react-router';
import { Check, Copy } from '@/components/icons';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { toAppError } from '@/lib/errors';
import { safeRedirectTarget } from '../components/SignInForm';
import { enrollTotp, verifyTotp, type EnrollTotpResult } from './api';

export function MfaEnroll({ redirectTo }: { redirectTo?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [enrollData, setEnrollData] = useState<EnrollTotpResult | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    void enrollTotp()
      .then((res) => {
        if (active) setEnrollData(res);
      })
      .catch((err: unknown) => {
        if (active) {
          const appErr = toAppError(err);
          setLoadError(t(appErr.messageKey, t('errors.unknown')));
        }
      });
    return () => {
      active = false;
    };
  }, [t]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!enrollData) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      await verifyTotp(enrollData.factorId, code);
      await navigate({ to: safeRedirectTarget(redirectTo) });
    } catch (err: unknown) {
      const appErr = toAppError(err);
      setSubmitError(t(appErr.messageKey, t('errors.unknown')));
    } finally {
      setSubmitting(false);
    }
  }

  if (loadError) {
    return (
      <Alert variant="danger" title="Gagal menyiapkan MFA">
        <p>{loadError}</p>
      </Alert>
    );
  }

  if (!enrollData) {
    return <p className="text-sm text-text-muted">{t('common.loading')}</p>;
  }

  return (
    <div className="space-y-5">
      <Alert variant="info" title="Verifikasi dua langkah wajib untuk pengurus">
        Pindai kode QR di bawah memakai Google Authenticator, Microsoft Authenticator, atau
        pengelola sandi Anda, lalu masukkan 6 digit kodenya.
      </Alert>

      <div className="flex flex-col items-center gap-3 rounded-2xl border border-divider bg-surface-subtle p-4">
        <img
          src={enrollData.qrSvg}
          alt="Kode QR untuk aplikasi autentikator MFA"
          width={200}
          height={200}
          className="rounded-xl bg-white p-2"
        />
        <div className="w-full space-y-1 text-center">
          <p className="text-xs font-medium text-text-muted">Atau masukkan kunci rahasia manual:</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <code
              data-testid="mfa-secret"
              className="max-w-full rounded-md border border-divider bg-surface px-2.5 py-1 text-sm font-semibold tracking-wider break-all text-text"
            >
              {enrollData.secret}
            </code>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={async () => {
                await navigator.clipboard.writeText(enrollData.secret);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            >
              {copied ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{copied ? t('common.copied') : t('common.copy')}</span>
            </Button>
          </div>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <FormField
          label="Kode 6 digit dari autentikator"
          required
          error={submitError ?? undefined}
        >
          <Input
            name="code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="num tracking-widest"
          />
        </FormField>

        <Button
          type="submit"
          size="lg"
          className="w-full"
          loading={submitting}
          loadingText="Memverifikasi…"
        >
          Aktifkan verifikasi dua langkah
        </Button>
      </form>
    </div>
  );
}
