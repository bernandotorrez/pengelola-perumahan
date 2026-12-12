import { createFileRoute, redirect, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { ensureAuthLoaded } from '@/features/auth/session';
import { useAuth } from '@/features/auth/useAuth';
import { redeemUnitInviteCode } from '@/features/structure/api';
import { toAppError } from '@/lib/errors';

export const Route = createFileRoute('/daftar/kode')({
  validateSearch: (search: Record<string, unknown>): { code?: string } => {
    const code = typeof search.code === 'string' && search.code ? search.code : undefined;
    return code ? { code } : {};
  },
  beforeLoad: async () => {
    const auth = await ensureAuthLoaded();
    if (!auth.session) {
      throw redirect({ href: '/masuk?redirect=%2Fdaftar%2Fkode' });
    }
  },
  component: DaftarKodePage,
});

function DaftarKodePage() {
  const { t } = useTranslation();
  const { signOut, refresh } = useAuth();
  const navigate = useNavigate();
  const search = Route.useSearch();
  const [code, setCode] = useState(search.code ?? '');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await redeemUnitInviteCode(code);
      if (!res.ok || !res.unit_id) {
        const key = res.error ?? 'invite.invalid_code';
        setError(t(key, t('errors.unknown')));
        return;
      }
      await refresh();
      toast.success(`Terhubung ke rumah ${res.unit_label ?? ''}. Lanjutkan data keluarga.`);
      await navigate({
        href: `/daftar/keluarga?unitId=${encodeURIComponent(res.unit_id)}`,
      });
    } catch (err: unknown) {
      const appErr = toAppError(err);
      setError(t(appErr.messageKey, t('errors.unknown')));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout>
      <PageHeader
        title="Masukkan Kode Rumah"
        subtitle="Hubungkan akun Anda dengan rumah di Perumahan KIR 2"
      />
      <Card>
        <CardContent className="space-y-4">
          <Alert variant="info" title="Kode dari Ketua RT atau Pengurus">
            Masukkan kode undangan rumah (contoh: <code>KIR2-ABCD-EFGH</code>) dari lembar undangan
            atau pindai kode QR rumah Anda.
          </Alert>

          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <FormField
              label="Kode undangan rumah"
              required
              error={error ?? undefined}
              hint="Huruf besar atau kecil tidak masalah."
            >
              <Input
                name="code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="KIR2-XXXX-XXXX"
                autoComplete="off"
                className="uppercase tracking-wider"
              />
            </FormField>

            <Button type="submit" size="lg" className="w-full" loading={submitting}>
              Hubungkan Rumah
            </Button>
          </form>

          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={async () => {
              await signOut();
              await navigate({ to: '/masuk' });
            }}
          >
            {t('auth.sign_out')}
          </Button>
        </CardContent>
      </Card>
    </AuthLayout>
  );
}
