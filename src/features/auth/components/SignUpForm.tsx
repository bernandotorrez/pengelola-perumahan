import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { TurnstileField, useTurnstile } from '@/components/security/TurnstileField';
import { useTenantName } from '@/features/tenant/TenantProvider';
import { supabase } from '@/lib/supabase';
import { PRIVACY_POLICY_VERSION, signUpSchema } from '../schemas';

export function SignUpForm() {
  const { t } = useTranslation();
  const estateName = useTenantName();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const turnstile = useTurnstile();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const parsed = signUpSchema.safeParse({
      full_name: fullName,
      email,
      password,
      consent,
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!nextErrors[key]) {
          nextErrors[key] = issue.message.startsWith('auth.') ? t(issue.message) : issue.message;
        }
      }
      setFieldErrors(nextErrors);
      const firstKey = Object.keys(nextErrors)[0];
      if (firstKey) {
        const el = formRef.current?.querySelector<HTMLElement>(`[name="${firstKey}"]`);
        el?.focus();
      }
      return;
    }

    setFieldErrors({});
    if (!turnstile.ready) {
      setFormError(t('auth.captcha_required'));
      return;
    }

    setSubmitting(true);
    try {
      const consentAt = new Date().toISOString();
      const { error } = await supabase.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: {
          emailRedirectTo: `${window.location.origin}/masuk`,
          ...turnstile.options,
          data: {
            full_name: parsed.data.full_name,
            privacy_consent_version: PRIVACY_POLICY_VERSION,
            privacy_consent_at: consentAt,
          },
        },
      });
      if (error) {
        setFormError(error.code === 'captcha_failed' ? t('auth.captcha_failed') : error.message);
        turnstile.reset();
        return;
      }
      setSubmittedEmail(parsed.data.email);
    } finally {
      setSubmitting(false);
    }
  }

  if (submittedEmail) {
    return (
      <Alert variant="success" title="Cek email Anda">
        <p>
          Kami mengirim tautan konfirmasi ke <strong>{submittedEmail}</strong>. Buka tautan di email
          tersebut lalu masuk menggunakan akun Anda.
        </p>
        <p className="mt-3">
          <Link to="/masuk" className="font-semibold underline">
            Kembali ke halaman masuk
          </Link>
        </p>
      </Alert>
    );
  }

  const errorList = Object.values(fieldErrors);

  return (
    <form ref={formRef} onSubmit={handleSubmit} noValidate className="space-y-4">
      {formError || errorList.length > 0 ? (
        <Alert variant="danger" title="Periksa isian formulir">
          {formError ? <p>{formError}</p> : null}
          {errorList.length > 0 ? (
            <ul className="list-disc pl-5">
              {errorList.map((msg) => (
                <li key={msg}>{msg}</li>
              ))}
            </ul>
          ) : null}
        </Alert>
      ) : null}

      <FormField label={t('auth.full_name')} required error={fieldErrors.full_name}>
        <Input
          name="full_name"
          type="text"
          autoComplete="name"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
      </FormField>

      <FormField label={t('auth.email')} required error={fieldErrors.email}>
        <Input
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </FormField>

      <FormField
        label={t('auth.password')}
        required
        hint="Minimal 8 karakter. Anda boleh menempel dari pengelola sandi."
        error={fieldErrors.password}
      >
        <PasswordInput
          name="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </FormField>

      <div className="space-y-2 rounded-xl border border-divider bg-surface-subtle p-3">
        <div className="flex items-start gap-3">
          <Checkbox
            id="consent"
            name="consent"
            checked={consent}
            onCheckedChange={(checked) => setConsent(checked === true)}
            aria-invalid={Boolean(fieldErrors.consent)}
            aria-describedby={fieldErrors.consent ? 'consent-error' : undefined}
          />
          <label htmlFor="consent" className="text-sm leading-relaxed text-text">
            Saya menyetujui Pengurus {estateName ?? 'Perumahan KIR 2'} memproses data saya dan
            keluarga saya sesuai{' '}
            <Link to="/kebijakan-privasi" className="font-semibold text-action underline">
              Kebijakan Privasi
            </Link>{' '}
            dan{' '}
            <Link to="/syarat-penggunaan" className="font-semibold text-action underline">
              Syarat Penggunaan
            </Link>
            .
          </label>
        </div>
        {fieldErrors.consent ? (
          <p id="consent-error" role="alert" className="text-sm font-medium text-danger-text">
            {fieldErrors.consent}
          </p>
        ) : null}
      </div>

      <TurnstileField turnstile={turnstile} />

      <Button
        type="submit"
        size="lg"
        className="w-full"
        loading={submitting}
        disabled={!turnstile.ready}
        loadingText="Mendaftar…"
      >
        {t('auth.sign_up')}
      </Button>
    </form>
  );
}
