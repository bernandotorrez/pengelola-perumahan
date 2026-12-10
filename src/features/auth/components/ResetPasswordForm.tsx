import { Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { PasswordInput } from '@/components/ui/password-input';
import { supabase } from '@/lib/supabase';
import { resetPasswordSchema } from '../schemas';

export function ResetPasswordForm({ mode = 'reset' }: { mode?: 'reset' | 'change' }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<'reauthenticate' | 'failed' | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const parsed = resetPasswordSchema.safeParse({ password, confirmPassword });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? 'form');
        if (!next[key])
          next[key] =
            key === 'confirmPassword' ? t('account.passwordMismatch') : t('account.passwordLength');
      }
      setFieldErrors(next);
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
      if (error) {
        setFormError(error.code === 'reauthentication_needed' ? 'reauthenticate' : 'failed');
        return;
      }
      setPassword('');
      setConfirmPassword('');
      if (mode === 'change') {
        toast.success(t('account.passwordChanged'));
      } else {
        await navigate({ to: '/masuk' });
      }
    } catch {
      setFormError('failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {formError ? (
        <Alert variant="danger" title={t('account.passwordFailed')}>
          <p>
            {t(formError === 'reauthenticate' ? 'account.reauthenticate' : 'account.passwordRetry')}
          </p>
          {formError === 'reauthenticate' && (
            <Link to="/lupa-sandi" className="underline">
              {t('auth.forgot_password')}
            </Link>
          )}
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

      <FormField label={t('account.confirmPassword')} required error={fieldErrors.confirmPassword}>
        <PasswordInput
          name="confirmPassword"
          autoComplete="new-password"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
        />
      </FormField>

      <Button
        type="submit"
        size="lg"
        className="w-full"
        loading={submitting}
        loadingText={t('common.saving')}
      >
        {t('account.savePassword')}
      </Button>
    </form>
  );
}
