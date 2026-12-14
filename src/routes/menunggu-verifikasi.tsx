import { useQuery } from '@tanstack/react-query';
import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ensureAuthLoaded, refreshAuthSession } from '@/features/auth/session';
import { useAuth } from '@/features/auth/useAuth';
import { getMySubmittedHousehold } from '@/features/onboarding/api';
import { hasRole, isBoard } from '@/lib/permissions';

export const Route = createFileRoute('/menunggu-verifikasi')({
  beforeLoad: async () => {
    const auth = await ensureAuthLoaded();
    if (!auth.session) {
      throw redirect({ href: '/masuk' });
    }
  },
  component: MenungguVerifikasiPage,
});

function MenungguVerifikasiPage() {
  const { session, signOut } = useAuth();
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<'pending' | 'rejected' | 'error' | null>(null);
  const navigate = useNavigate();
  const userId = session?.user.id ?? '';

  const hhQuery = useQuery({
    queryKey: ['onboarding', 'submitted-household', userId],
    queryFn: () => getMySubmittedHousehold(userId),
    enabled: Boolean(userId),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const hh = hhQuery.data;

  async function checkStatus() {
    setChecking(true);
    setCheckResult(null);
    try {
      const [auth, household] = await Promise.all([refreshAuthSession(), hhQuery.refetch()]);
      const verified =
        auth.claims !== null &&
        (hasRole(auth.claims, 'warga') ||
          isBoard(auth.claims) ||
          auth.claims.owned_unit_ids.length > 0);
      if (verified) {
        await navigate({ to: '/' });
      } else if (household.data?.status === 'rejected') {
        setCheckResult('rejected');
      } else {
        setCheckResult('pending');
      }
    } catch {
      setCheckResult('error');
    } finally {
      setChecking(false);
    }
  }

  return (
    <AuthLayout>
      <PageHeader title="Menunggu Verifikasi" />
      <Card>
        <CardContent className="space-y-4">
          {hh?.status === 'rejected' ? (
            <Alert variant="danger" title="Pengajuan keluarga perlu diperbaiki">
              {hh.rejection_reason ?? 'Ketua RT meminta perbaikan data keluarga Anda.'}
            </Alert>
          ) : !hhQuery.isLoading && !hh ? (
            <Alert variant="info" title="Lengkapi data keluarga">
              Rumah Anda sudah terhubung. Silakan isi data keluarga untuk dikirim ke Ketua RT.
            </Alert>
          ) : (
            <Alert variant="warning" title="Data keluarga sedang diperiksa Ketua RT">
              Anda akan menerima notifikasi setelah Ketua RT menyetujui data keluarga Anda.
            </Alert>
          )}

          {checkResult === 'pending' ? (
            <Alert variant="info" title="Masih dalam proses verifikasi">
              Ketua RT belum menyetujui data keluarga Anda. Anda akan diarahkan ke dasbor begitu
              disetujui.
            </Alert>
          ) : null}
          {checkResult === 'rejected' ? (
            <Alert variant="danger" title="Pengajuan perlu diperbaiki">
              Ketua RT meminta perbaikan. Lihat catatannya di atas, lalu perbaiki data keluarga
              Anda.
            </Alert>
          ) : null}
          {checkResult === 'error' ? (
            <Alert variant="danger" title="Gagal memeriksa status">
              Periksa koneksi internet Anda lalu coba lagi.
            </Alert>
          ) : null}

          <div className="flex flex-col gap-2">
            {hh?.status === 'rejected' || (!hhQuery.isLoading && !hh) ? (
              <Link
                to="/daftar/keluarga"
                className="sp-focus inline-flex min-h-[44px] items-center justify-center rounded-xl bg-action px-4 py-2 font-semibold text-on-action no-underline hover:bg-action-hover"
              >
                {hh?.status === 'rejected' ? 'Perbaiki Data Keluarga' : 'Isi Data Keluarga'}
              </Link>
            ) : (
              <Button
                variant="primary"
                loading={checking}
                loadingText="Memeriksa…"
                onClick={checkStatus}
              >
                Periksa status sekarang
              </Button>
            )}
            <Link
              to="/info"
              className="sp-focus inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border-control bg-surface px-4 py-2 font-semibold text-text no-underline hover:bg-surface-subtle"
            >
              Lihat pengumuman publik
            </Link>
            <Button
              variant="outline"
              onClick={async () => {
                await signOut();
                await navigate({ to: '/masuk' });
              }}
            >
              Keluar
            </Button>
          </div>
        </CardContent>
      </Card>
    </AuthLayout>
  );
}
