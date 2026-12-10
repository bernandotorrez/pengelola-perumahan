import { useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { toAppError } from '@/lib/errors';
import { safeRedirectTarget } from '../components/SignInForm';
import { listVerifiedTotpFactors, verifyTotp } from './api';

export function MfaChallenge({ redirectTo }: { redirectTo?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    void listVerifiedTotpFactors()
      .then((factors) => {
        if (!active) return;
        const first = factors[0];
        if (!first) {
          void navigate({ to: '/akun/keamanan/mfa' });
          return;
        }
        setFactorId(first.id);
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
  }, [navigate, t]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      await verifyTotp(factorId, code);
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
      <Alert variant="danger" title="Gagal memuat autentikator">
        <p>{loadError}</p>
      </Alert>
    );
  }

  if (!factorId) {
    return <p className="text-sm text-text-muted">{t('common.loading')}</p>;
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <Alert variant="info" title="Masukkan kode verifikasi">
        Buka aplikasi autentikator Anda dan masukkan kode 6 digit untuk melanjutkan ke area
        pengurus.
      </Alert>

      <FormField label="Kode 6 digit" required error={submitError ?? undefined}>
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
        Verifikasi
      </Button>
    </form>
  );
}
