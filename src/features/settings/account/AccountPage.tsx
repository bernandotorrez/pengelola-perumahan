import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/features/auth/useAuth';
import { SecurityPostContact } from '@/features/home/SecurityPostContact';
import { formatPhoneDisplay, normalizePhone } from '@/lib/phone';
import { supabase } from '@/lib/supabase';

type Profile = { full_name: string; phone: string | null };
const accountLinks = [
  { to: '/akun/keamanan', label: 'security' },
  { to: '/akun/privasi', label: 'privacy' },
  { to: '/akun/tampilan', label: 'appearance' },
] as const;

export function AccountPage() {
  const { t } = useTranslation();
  const { claims, session, signOut } = useAuth();
  const navigate = useNavigate();
  const client = useQueryClient();
  const userId = session?.user.id ?? '';
  const estateId = claims?.estate_id ?? '';
  const profileKey = ['account', 'profile', estateId, userId];
  const profile = useQuery({
    queryKey: profileKey,
    enabled: Boolean(estateId && userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('full_name, phone')
        .eq('estate_id', estateId)
        .eq('id', userId)
        .single();
      if (error) throw error;
      return data;
    },
  });
  const save = useMutation({
    mutationFn: async (values: Profile) => {
      const { data, error } = await supabase
        .from('profiles')
        .update(values)
        .eq('estate_id', estateId)
        .eq('id', userId)
        .select('full_name, phone')
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (updated) => {
      client.setQueryData(profileKey, updated);
      void client.invalidateQueries({ queryKey: ['home', 'identity', estateId, userId] });
      toast.success(t('account.profileSaved'));
    },
  });
  const logout = useMutation({
    mutationFn: signOut,
    onSuccess: () => {
      client.clear();
      void navigate({ to: '/masuk', replace: true });
    },
  });

  return (
    <div className="space-y-4">
      <PageHeader title={t('nav.account')} />
      <Card>
        <CardHeader>
          <CardTitle>{t('account.profile')}</CardTitle>
        </CardHeader>
        <CardContent>
          {profile.isPending ? (
            <p role="status">{t('common.loading')}</p>
          ) : profile.data ? (
            <ProfileForm
              key={userId}
              profile={profile.data}
              email={session?.user.email}
              saving={save.isPending}
              failed={save.isError}
              onSave={save.mutate}
            />
          ) : (
            <Button variant="outline" onClick={() => void profile.refetch()}>
              {t('account.reloadProfile')}
            </Button>
          )}
        </CardContent>
      </Card>
      <nav aria-label={t('account.navigation')}>
        <ul className="flex flex-wrap gap-2">
          {accountLinks.map(({ to, label }) => (
            <li key={to}>
              <Button asChild variant="outline">
                <Link to={to}>{t(`account.${label}`)}</Link>
              </Button>
            </li>
          ))}
        </ul>
      </nav>
      <Card>
        <CardHeader>
          <CardTitle>{t('common.help')}</CardTitle>
        </CardHeader>
        <CardContent>
          <SecurityPostContact />
        </CardContent>
      </Card>
      {logout.isError && <Alert variant="danger" title={t('account.logoutFailed')} />}
      <Button variant="outline" loading={logout.isPending} onClick={() => logout.mutate()}>
        {t('auth.sign_out')}
      </Button>
    </div>
  );
}

function ProfileForm({
  profile,
  email,
  saving,
  failed,
  onSave,
}: {
  profile: Profile;
  email?: string;
  saving: boolean;
  failed: boolean;
  onSave: (values: Profile) => void;
}) {
  const { t } = useTranslation();
  const [name, setName] = useState(profile.full_name);
  const [phone, setPhone] = useState(formatPhoneDisplay(profile.phone));
  const [nameError, setNameError] = useState(false);
  const [phoneError, setPhoneError] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fullName = name.trim();
    const normalizedPhone = phone.trim() ? normalizePhone(phone) : null;
    const invalidName = fullName.length < 2 || fullName.length > 120;
    const invalidPhone =
      Boolean(phone.trim()) && (!normalizedPhone || !/^\+?[\d\s()-]+$/.test(phone.trim()));
    setNameError(invalidName);
    setPhoneError(invalidPhone);
    if (!invalidName && !invalidPhone) onSave({ full_name: fullName, phone: normalizedPhone });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {failed && <Alert variant="danger" title={t('account.profileFailed')} />}
      <FormField
        label={t('auth.full_name')}
        required
        error={nameError ? t('account.invalidName') : undefined}
      >
        <Input
          name="full_name"
          autoComplete="name"
          maxLength={120}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </FormField>
      <FormField label={t('auth.email')}>
        <Input name="email" type="email" autoComplete="email" value={email ?? ''} readOnly />
      </FormField>
      <FormField
        label={`${t('account.phone')} ${t('common.optional')}`}
        error={phoneError ? t('account.invalidPhone') : undefined}
      >
        <Input
          name="phone"
          type="tel"
          autoComplete="tel"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
        />
      </FormField>
      <Button type="submit" loading={saving} loadingText={t('common.saving')}>
        {t('common.save')}
      </Button>
    </form>
  );
}
