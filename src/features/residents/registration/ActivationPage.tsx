import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { landingPathFor } from '@/components/layout/navigation';
import { PageHeader } from '@/components/layout/PageHeader';
import { TurnstileField, useTurnstile } from '@/components/security/TurnstileField';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { FormField } from '@/components/ui/form-field';
import { PasswordInput } from '@/components/ui/password-input';
import { Skeleton } from '@/components/ui/skeleton';
import { PRIVACY_POLICY_VERSION, resetPasswordSchema } from '@/features/auth/schemas';
import { refreshAuthSession } from '@/features/auth/session';
import { useTenantName } from '@/features/tenant/TenantProvider';
import { APP_NAME } from '@/lib/brand';
import { supabase } from '@/lib/supabase';
import { readActivationToken } from './activationLink';
import { activateAccount, checkActivationToken } from './api';
import { registrationErrorKey, toRegistrationError } from './errors';

type LinkState = 'checking' | 'valid' | 'invalid';

/**
 * Public page opened from the WhatsApp link: the resident sets their own password and is signed in.
 * The token is read from the URL fragment once, removed from the address bar and history straight away, and
 * kept only in a ref (never in storage or a query cache).
 */
export function ActivationPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const turnstile = useTurnstile();
  const estateName = useTenantName();
  // Read once on the first render; the effect below removes the fragment from the address bar.
  const [token, setToken] = useState<string | null>(() => readActivationToken(window.location.hash));
  const [linkState, setLinkState] = useState<LinkState>(token ? 'checking' : 'invalid');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    // Drop the fragment (and with it the token) from the address bar, history and anything reading location.
    window.history.replaceState(window.history.state, '', window.location.pathname);
  }, []);

  useEffect(() => {
    if (!token) return undefined;
    let cancelled = false;
    checkActivationToken(token)
      .then((valid) => {
        if (!cancelled) setLinkState(valid ? 'valid' : 'invalid');
      })
      .catch(() => {
        if (!cancelled) setLinkState('invalid');
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = resetPasswordSchema.safeParse({ password, confirmPassword });
    const next: Record<string, string> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!next[key])
          next[key] =
            key === 'confirmPassword' ? t('account.passwordMismatch') : t('account.passwordLength');
      }
    }
    if (!consent) next.consent = t('residentRegistration.activation.consentRequired');
    setFieldErrors(next);
    if (Object.keys(next).length > 0 || !parsed.success || !token) return;
    if (!turnstile.ready) {
      setFormError(t('auth.captcha_required'));
      return;
    }

    setSubmitting(true);
    try {
      const email = await activateAccount({
        token,
        password: parsed.data.password,
        consentVersion: PRIVACY_POLICY_VERSION,
      });
      setToken(null);
      setPassword('');
      setConfirmPassword('');
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password: parsed.data.password,
        options: turnstile.options,
      });
      if (error) {
        turnstile.reset();
        await navigate({ to: '/masuk' });
        return;
      }
      const state = await refreshAuthSession();
      await navigate({ to: state.claims ? landingPathFor(state.claims.roles) : '/' });
    } catch (err) {
      const code = toRegistrationError(err).code;
      if (code === 'resident.activation_invalid') {
        setLinkState('invalid');
      } else {
        setFormError(t(registrationErrorKey(code)));
      }
      turnstile.reset();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <PageHeader title={t('residentRegistration.activation.title')} />
      <Card>
        <CardContent>
          {linkState === 'checking' ? (
            <Skeleton className="h-40 w-full" aria-label={t('common.loading')} />
          ) : linkState === 'invalid' ? (
            <Alert variant="danger" title={t('residentRegistration.activation.invalidTitle')}>
              <p>{t('residentRegistration.activation.invalidBody')}</p>
              <p className="mt-3">
                <Link to="/masuk" className="font-semibold underline">
                  {t('residentRegistration.activation.toSignIn')}
                </Link>
              </p>
            </Alert>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <p className="text-sm text-text-muted">{t('residentRegistration.activation.intro')}</p>
              {formError ? (
                <Alert variant="danger" title={t('account.passwordFailed')}>
                  <p>{formError}</p>
                </Alert>
              ) : null}
              <FormField
                label={t('account.newPassword')}
                required
                hint={t('account.passwordLength')}
                error={fieldErrors.password}
              >
                <PasswordInput
                  name="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </FormField>
              <FormField
                label={t('account.confirmPassword')}
                required
                error={fieldErrors.confirmPassword}
              >
                <PasswordInput
                  name="confirmPassword"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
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
                    {t('residentRegistration.activation.consentPrefix', {
                      estate: estateName ?? APP_NAME,
                    })}{' '}
                    <Link to="/kebijakan-privasi" className="font-semibold text-action underline">
                      {t('residentRegistration.activation.privacyPolicy')}
                    </Link>{' '}
                    {t('residentRegistration.activation.and')}{' '}
                    <Link to="/syarat-penggunaan" className="font-semibold text-action underline">
                      {t('residentRegistration.activation.terms')}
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
                loadingText={t('common.saving')}
              >
                {t('residentRegistration.activation.submit')}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </AuthLayout>
  );
}
