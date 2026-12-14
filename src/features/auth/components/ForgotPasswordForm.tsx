import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { TurnstileField, useTurnstile } from '@/components/security/TurnstileField';
import { supabase } from '@/lib/supabase';
import { forgotPasswordSchema } from '../schemas';

export function ForgotPasswordForm() {
  const { t } = useTranslation();
  const turnstile = useTurnstile();
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Masukkan email yang valid.');
      return;
    }

    if (!turnstile.ready) {
      setError(t('auth.captcha_required'));
      return;
    }

    setSubmitting(true);
    try {
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
        redirectTo: `${window.location.origin}/atur-sandi`,
        ...turnstile.options,
      });
      if (resetError) {
        setError(
          resetError.code === 'captcha_failed' ? t('auth.captcha_failed') : resetError.message,
        );
        turnstile.reset();
        return;
      }
      setSent(true);
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <Alert variant="success" title="Tautan terkirim">
        <p>
          Jika email <strong>{email}</strong> terdaftar, tautan untuk mengatur ulang kata sandi
          telah dikirim ke kotak masuk Anda.
        </p>
        <p className="mt-3">
          <Link to="/masuk" className="font-semibold underline">
            Kembali ke halaman masuk
          </Link>
        </p>
      </Alert>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      <FormField label="Email" required error={error ?? undefined}>
        <Input
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </FormField>

      <TurnstileField turnstile={turnstile} />

      <Button
        type="submit"
        size="lg"
        className="w-full"
        loading={submitting}
        disabled={!turnstile.ready}
        loadingText="Mengirim…"
      >
        Kirim tautan atur ulang
      </Button>
    </form>
  );
}
