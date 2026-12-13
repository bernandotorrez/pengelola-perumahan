import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { useTenantName } from '@/features/tenant/TenantProvider';
import { acceptHouseholdMemberInvite } from '@/features/family/api';
import { toAppError } from '@/lib/errors';

export const Route = createFileRoute('/undangan/$token')({
  component: AcceptHouseholdInvitePage,
});

function AcceptHouseholdInvitePage() {
  const { token } = Route.useParams();
  const { t } = useTranslation();
  const { session, refresh } = useAuth();
  const estateName = useTenantName();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);

  async function handleAccept() {
    setError(null);
    setAccepting(true);
    try {
      await acceptHouseholdMemberInvite(token);
      await refresh();
      toast.success('Akun Anda berhasil dihubungkan dengan keluarga.');
      await navigate({ to: '/keluarga' });
    } catch (err: unknown) {
      setError(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setAccepting(false);
    }
  }

  return (
    <main id="main" className="mx-auto max-w-md px-4 py-8">
      <PageHeader
        title="Undangan Anggota Keluarga"
        subtitle={`Gabungkan akun Anda ke data keluarga ${estateName ?? 'Perumahan KIR 2'}.`}
      />
      <Card>
        <CardContent className="space-y-4 pt-6">
          {error ? (
            <Alert variant="danger" title="Undangan tidak dapat diproses">
              {error}
            </Alert>
          ) : null}

          {!session ? (
            <>
              <Alert variant="info" title="Masuk atau daftar akun terlebih dahulu">
                Setelah masuk ke akun Anda, buka kembali tautan ini untuk bergabung ke rumah.
              </Alert>
              <Link
                to="/masuk"
                search={{ redirect: `/undangan/${token}` }}
                className="sp-focus inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-action px-4 py-2 font-semibold text-on-action no-underline"
              >
                Masuk untuk Menerima Undangan
              </Link>
            </>
          ) : (
            <Button
              type="button"
              size="lg"
              className="w-full"
              loading={accepting}
              onClick={handleAccept}
            >
              Gabung ke Keluarga Sekarang
            </Button>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
