import { useMutation } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { inviteFirstAdmin, type InviteFirstAdminResult } from './api';
import { platformErrorKey, toPlatformError } from './errors';
import { estateHomeUrl } from './links';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FIELD_IDS = { email: 'invite-admin-email', name: 'invite-admin-name' };

export interface InviteTarget {
  id: string;
  name: string;
  slug: string;
}

/** Invites the first Admin Sistem of an estate through the platform-invite-admin Edge Function. Render only while open. */
export function InviteAdminDialog({ estate, onClose }: { estate: InviteTarget; onClose: () => void }) {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState<InviteFirstAdminResult | null>(null);
  const [sentTo, setSentTo] = useState('');
  const doneButton = useRef<HTMLButtonElement>(null);

  const invite = useMutation({
    mutationFn: inviteFirstAdmin,
    onSuccess: (value, input) => {
      setSentTo(input.email.trim().toLowerCase());
      setResult(value);
    },
  });

  useEffect(() => {
    if (result) doneButton.current?.focus();
  }, [result]);

  const emailInvalid = !EMAIL_PATTERN.test(email.trim()) || email.trim().length > 254;
  const trimmedName = fullName.trim();
  const nameInvalid = trimmedName.length < 2 || trimmedName.length > 120;
  const emailError = submitted && emailInvalid ? t('platform.email_invalid') : undefined;
  const nameError = submitted && nameInvalid ? t('platform.full_name_invalid') : undefined;
  const failure = invite.isError ? toPlatformError(invite.error) : null;
  const signInUrl = `${estateHomeUrl(estate.slug)}/masuk`;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    invite.reset();
    if (emailInvalid || nameInvalid) {
      document.getElementById(emailInvalid ? FIELD_IDS.email : FIELD_IDS.name)?.focus();
      return;
    }
    invite.mutate({ estateId: estate.id, email, fullName });
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !invite.isPending) onClose();
      }}
    >
      <DialogContent>
        {result ? (
          <>
            <DialogHeader>
              <DialogTitle>{t('platform.invite_title')}</DialogTitle>
              <DialogDescription role="status">
                {t(result.invited ? 'platform.invite_sent' : 'platform.invite_existing', {
                  email: sentTo,
                })}
              </DialogDescription>
            </DialogHeader>
            <p className="text-sm text-text">
              <span className="font-semibold">{t('platform.invite_sign_in')}: </span>
              <a
                href={signInUrl}
                className="sp-focus rounded-md font-medium break-all text-action underline"
              >
                {signInUrl}
              </a>
            </p>
            <DialogFooter>
              <Button ref={doneButton} onClick={onClose}>
                {t('platform.done')}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <DialogHeader className="mb-0">
              <DialogTitle>{t('platform.invite_title')}</DialogTitle>
              <DialogDescription>{t('platform.invite_desc', { name: estate.name })}</DialogDescription>
            </DialogHeader>

            {failure ? (
              <Alert variant="danger" role="alert">
                {t(platformErrorKey(failure.code))}
              </Alert>
            ) : null}

            <p className="text-sm text-text-muted">
              {t('platform.invite_sign_in')}: <span className="break-all">{signInUrl}</span>
            </p>

            <FormField id={FIELD_IDS.email} label={t('platform.email')} required error={emailError}>
              <Input
                type="email"
                name="email"
                autoComplete="off"
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </FormField>

            <FormField id={FIELD_IDS.name} label={t('platform.full_name')} required error={nameError}>
              <Input
                name="full_name"
                autoComplete="off"
                maxLength={120}
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
              />
            </FormField>

            <DialogFooter>
              <Button variant="outline" onClick={onClose} disabled={invite.isPending}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" loading={invite.isPending}>
                {t('platform.invite_submit')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
