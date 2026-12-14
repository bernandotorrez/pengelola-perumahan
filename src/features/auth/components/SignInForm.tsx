import { Link, useNavigate } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { TurnstileField, useTurnstile } from '@/components/security/TurnstileField';
import { supabase } from '@/lib/supabase';
import { landingPathFor } from '@/components/layout/navigation';
import { platformRedirectTarget } from '@/features/platform/guard';
import { getIsPlatformAdmin } from '@/features/tenant/api';
import { signInSchema } from '../schemas';
import { refreshAuthSession } from '../session';

export function safeRedirectTarget(raw?: string): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) {
    return '/';
  }
  return raw;
}

async function isPlatformAdminSafe(): Promise<boolean> {
  try {
    return await getIsPlatformAdmin();
  } catch {
    return false;
  }
}

export function SignInForm({ redirectTo }: { redirectTo?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const turnstile = useTurnstile();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const parsed = signInSchema.safeParse({ email, password });
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setFieldErrors(nextErrors);
      const firstKey = Object.keys(nextErrors)[0];
      if (firstKey) {
        formRef.current?.querySelector<HTMLElement>(`[name="${firstKey}"]`)?.focus();
      }
      return;
    }

    if (!turnstile.ready) {
      setFieldErrors({});
      setFormError(t('auth.captcha_required'));
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: parsed.data.email,
        password: parsed.data.password,
        options: turnstile.options,
      });

      if (error) {
        setFormError(
          error.code === 'captcha_failed'
            ? t('auth.captcha_failed')
            : 'Email atau kata sandi salah, atau email belum dikonfirmasi.',
        );
        turnstile.reset();
        return;
      }

      const nextState = await refreshAuthSession();
      const target = safeRedirectTarget(redirectTo);

      if (!nextState.claims?.estate_id) {
        // A platform admin has no estate by design (D41): send it to the console, not to the invite-code page.
        if (await isPlatformAdminSafe()) {
          await navigate({ to: platformRedirectTarget(redirectTo) });
          return;
        }
        await navigate({ to: '/daftar/kode' });
        return;
      }

      const explicit = Boolean(redirectTo && safeRedirectTarget(redirectTo) !== '/');
      await navigate({ to: explicit ? target : landingPathFor(nextState.claims.roles) });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-4">
      {formError ? (
        <Alert variant="danger" title="Gagal masuk">
          <p>{formError}</p>
        </Alert>
      ) : null}

      <FormField label={t('auth.email')} required error={fieldErrors.email}>
        <Input
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </FormField>

      <FormField label={t('auth.password')} required error={fieldErrors.password}>
        <PasswordInput
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </FormField>

      <TurnstileField turnstile={turnstile} />

      <div className="flex justify-end">
        <Link to="/lupa-sandi" className="sp-focus text-sm font-semibold text-action underline">
          {t('auth.forgot_password')}?
        </Link>
      </div>

      <Button
        type="submit"
        size="lg"
        className="w-full"
        loading={submitting}
        loadingText="Masuk…"
        disabled={!turnstile.ready}
      >
        {t('auth.sign_in')}
      </Button>
    </form>
  );
}
