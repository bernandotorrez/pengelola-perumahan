import { useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Check, Copy, Link2 } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { createHouseholdMemberInvite, getMyFamilyBundle } from '@/features/family/api';
import { toAppError } from '@/lib/errors';

export const Route = createFileRoute('/_warga/keluarga/undang')({
  component: UndangAnggotaPage,
});

function UndangAnggotaPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const householdId = claims?.household_id ?? '';
  const isHead = claims?.is_household_head ?? false;

  const bundleQuery = useQuery({
    queryKey: ['family', householdId],
    queryFn: () => getMyFamilyBundle(householdId),
    enabled: Boolean(householdId),
  });

  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const candidates = (bundleQuery.data?.residents ?? []).filter(
    (r) => r.is_active && !r.user_id,
  );

  async function handleGenerate(residentId: string) {
    setBusyId(residentId);
    try {
      const token = await createHouseholdMemberInvite(residentId);
      setInviteUrl(`${window.location.origin}/undangan/${encodeURIComponent(token)}`);
      setCopied(false);
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Undang Anggota Keluarga"
        subtitle="Buat tautan undangan pribadi untuk anggota rumah berusia 13 tahun ke atas."
        backTo="/keluarga"
      />

      {!isHead ? (
        <Alert variant="warning" title="Hanya Kepala Keluarga">
          Tautan undangan anggota hanya dapat dibuat oleh Kepala Keluarga.
        </Alert>
      ) : null}

      {inviteUrl ? (
        <Alert variant="success" title="Tautan undangan siap dibagikan (berlaku 7 hari)">
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="break-all rounded bg-surface px-2 py-1 text-xs">{inviteUrl}</code>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={async () => {
                await navigator.clipboard.writeText(inviteUrl);
                setCopied(true);
              }}
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span>{copied ? t('common.copied') : t('common.copy')}</span>
            </Button>
          </div>
        </Alert>
      ) : null}

      {candidates.length === 0 ? (
        <EmptyState
          icon={<Link2 className="h-6 w-6" aria-hidden="true" />}
          title="Semua anggota sudah memiliki akun"
          description="Tambahkan anggota baru di halaman Keluarga terlebih dahulu bila diperlukan."
        />
      ) : (
        <div className="space-y-3">
          {candidates.map((m) => (
            <Card key={m.id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div>
                  <p className="font-semibold text-text">{m.full_name}</p>
                  <p className="text-xs text-text-muted">
                    {t(`enums.relationship.${m.relationship}`)}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={!isHead}
                  loading={busyId === m.id}
                  onClick={() => handleGenerate(m.id)}
                >
                  Buat Tautan Undangan
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
