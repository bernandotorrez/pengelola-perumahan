import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ensureAuthLoaded } from '@/features/auth/session';
import { useAuth } from '@/features/auth/useAuth';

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
  const { signOut, refresh } = useAuth();
  const navigate = useNavigate();

  return (
    <main id="main" className="mx-auto max-w-md px-4 py-8">
      <PageHeader title="Menunggu Verifikasi" />
      <Card>
        <CardContent className="space-y-4">
          <Alert variant="warning" title="Data keluarga sedang diperiksa Ketua RT">
            Anda akan menerima notifikasi setelah Ketua RT menyetujui data keluarga Anda.
          </Alert>
          <div className="flex flex-col gap-2">
            <Button
              variant="primary"
              onClick={async () => {
                await refresh();
                await navigate({ to: '/' });
              }}
            >
              Periksa status sekarang
            </Button>
            <Link
              to="/info"
              className="focus-ring inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-border-control bg-surface px-4 py-2 font-semibold text-text no-underline hover:bg-surface-subtle"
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
    </main>
  );
}
