import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, Link, redirect, useNavigate } from '@tanstack/react-router';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ensureAuthLoaded } from '@/features/auth/session';
import { useAuth } from '@/features/auth/useAuth';
import { getMySubmittedHousehold } from '@/features/onboarding/api';
import { HouseholdWizard } from '@/features/onboarding/HouseholdWizard';
import { listMyUnitClaims } from '@/features/structure/api';

export const Route = createFileRoute('/daftar/keluarga')({
  validateSearch: (search: Record<string, unknown>): { unitId?: string } => {
    const unitId = typeof search.unitId === 'string' && search.unitId ? search.unitId : undefined;
    return unitId ? { unitId } : {};
  },
  beforeLoad: async () => {
    const auth = await ensureAuthLoaded();
    if (!auth.session) {
      throw redirect({ href: '/masuk?redirect=%2Fdaftar%2Fkeluarga' });
    }
    if (!auth.claims?.estate_id) {
      throw redirect({ href: '/daftar/kode' });
    }
  },
  component: DaftarKeluargaPage,
});

function DaftarKeluargaPage() {
  const { session, refresh } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { unitId } = Route.useSearch();
  const userId = session?.user.id ?? '';

  const claimsQuery = useQuery({
    queryKey: ['onboarding', 'unit-claims'],
    queryFn: listMyUnitClaims,
    enabled: Boolean(userId),
  });

  const hhQuery = useQuery({
    queryKey: ['onboarding', 'submitted-household', userId],
    queryFn: () => getMySubmittedHousehold(userId),
    enabled: Boolean(userId),
  });

  const defaultName =
    typeof session?.user.user_metadata?.full_name === 'string'
      ? session.user.user_metadata.full_name
      : '';

  if (claimsQuery.isLoading || hhQuery.isLoading) {
    return (
      <main id="main" className="mx-auto max-w-xl px-4 py-8">
        <Skeleton className="h-64 w-full" />
      </main>
    );
  }

  const claims = claimsQuery.data ?? [];
  const existing = hhQuery.data;

  if (existing?.status === 'pending_verification') {
    return (
      <main id="main" className="mx-auto max-w-md px-4 py-8">
        <PageHeader title="Data Keluarga" backTo="/menunggu-verifikasi" />
        <Card>
          <CardContent className="space-y-4">
            <Alert variant="info" title="Menunggu verifikasi Ketua RT">
              Data keluarga Anda sudah dikirim dan sedang ditinjau oleh Ketua RT.
            </Alert>
            <Link
              to="/menunggu-verifikasi"
              className="focus-ring inline-flex min-h-[44px] w-full items-center justify-center rounded-[10px] bg-action px-4 py-2 font-semibold text-on-action no-underline"
            >
              Ke Status Verifikasi
            </Link>
          </CardContent>
        </Card>
      </main>
    );
  }

  if (claims.length === 0 && !existing) {
    return (
      <main id="main" className="mx-auto max-w-md px-4 py-8">
        <PageHeader title="Data Keluarga" />
        <Card>
          <CardContent className="space-y-4">
            <Alert variant="warning" title="Belum ada rumah yang terhubung">
              Tukarkan kode undangan rumah Anda terlebih dahulu sebelum mengisi data keluarga.
            </Alert>
            <Link
              to="/daftar/kode"
              className="focus-ring inline-flex min-h-[44px] w-full items-center justify-center rounded-[10px] bg-action px-4 py-2 font-semibold text-on-action no-underline"
            >
              Masukkan Kode Rumah
            </Link>
          </CardContent>
        </Card>
      </main>
    );
  }

  const normalizedClaims =
    claims.length > 0
      ? claims
      : existing
        ? [{ unit_id: existing.unit_id, unit_label: 'Rumah Anda', rt_number: 1 }]
        : [];

  return (
    <main id="main" className="mx-auto max-w-xl px-4 py-8">
      <PageHeader
        title="Data Keluarga & Penghuni"
        subtitle="Isi data kepala keluarga dan anggota rumah tangga untuk verifikasi Ketua RT."
      />
      <HouseholdWizard
        claims={normalizedClaims}
        initialUnitId={unitId}
        defaultHeadName={defaultName}
        existingHousehold={existing}
        onCompleted={async () => {
          await queryClient.invalidateQueries({ queryKey: ['onboarding'] });
          await refresh();
          await navigate({ to: '/menunggu-verifikasi' });
        }}
      />
    </main>
  );
}
