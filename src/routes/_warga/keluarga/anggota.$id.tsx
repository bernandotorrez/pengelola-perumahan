import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { NIKInput } from '@/components/ui/nik-input';
import { PhoneInput } from '@/components/ui/phone-input';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import {
  deactivateHouseholdMember,
  getMyFamilyBundle,
  upsertHouseholdMember,
} from '@/features/family/api';
import { toAppError } from '@/lib/errors';

export const Route = createFileRoute('/_warga/keluarga/anggota/$id')({
  component: AnggotaDetailPage,
});

function AnggotaDetailPage() {
  const { id } = Route.useParams();
  const { t } = useTranslation();
  const { claims } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const householdId = claims?.household_id ?? '';
  const isHead = claims?.is_household_head ?? false;

  const bundleQuery = useQuery({
    queryKey: ['family', householdId],
    queryFn: () => getMyFamilyBundle(householdId),
    enabled: Boolean(householdId),
  });

  const member = bundleQuery.data?.residents.find((r) => r.id === id);

  const [fullName, setFullName] = useState<string | null>(null);
  const [phone, setPhone] = useState<string | null | undefined>(undefined);
  const [occupation, setOccupation] = useState<string | null>(null);
  const [newNik, setNewNik] = useState('');
  const [saving, setSaving] = useState(false);
  const [deactivateOpen, setDeactivateOpen] = useState(false);

  if (bundleQuery.isLoading) {
    return (
      <div className="space-y-4">
        <PageHeader title="Detail Anggota Keluarga" backTo="/keluarga" />
        <Skeleton className="h-44 w-full" />
      </div>
    );
  }

  if (!member) {
    return (
      <div className="space-y-4">
        <PageHeader title="Anggota tidak ditemukan" backTo="/keluarga" />
      </div>
    );
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!householdId || !member) return;
    if (newNik && !/^[0-9]{16}$/.test(newNik)) {
      toast.error(t('identity.invalid_format'));
      return;
    }
    setSaving(true);
    try {
      await upsertHouseholdMember(householdId, {
        id: member.id,
        full_name: (fullName ?? member.full_name).trim(),
        relationship: member.relationship,
        phone: phone !== undefined ? phone : member.phone,
        occupation: occupation !== null ? occupation.trim() || null : member.occupation,
        ...(newNik ? { nik: newNik } : {}),
      });
      toast.success('Data anggota keluarga disimpan.');
      setNewNik('');
      void queryClient.invalidateQueries({ queryKey: ['family', householdId] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeactivate() {
    if (!member) return;
    setSaving(true);
    try {
      await deactivateHouseholdMember(member.id);
      toast.success('Anggota keluarga dinonaktifkan.');
      void queryClient.invalidateQueries({ queryKey: ['family', householdId] });
      await navigate({ to: '/keluarga' });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={member.full_name}
        subtitle={t(`enums.relationship.${member.relationship}`)}
        backTo="/keluarga"
      />
      <Card>
        <CardContent className="pt-6">
          <form onSubmit={handleSave} className="space-y-4">
            <FormField label="Nama lengkap" required>
              <Input
                disabled={!isHead}
                value={fullName ?? member.full_name}
                onChange={(e) => setFullName(e.target.value)}
              />
            </FormField>
            <FormField label="Nomor WhatsApp / HP">
              <PhoneInput
                disabled={!isHead}
                value={phone !== undefined ? phone : member.phone}
                onValueChange={(v) => setPhone(v)}
              />
            </FormField>
            <FormField label="Pekerjaan">
              <Input
                disabled={!isHead}
                value={occupation ?? member.occupation ?? ''}
                onChange={(e) => setOccupation(e.target.value)}
              />
            </FormField>
            <FormField
              label="Perbarui NIK (16 digit, opsional)"
              hint={`NIK saat ini: ${member.nik_masked ?? 'Belum diisi'}`}
            >
              <NIKInput
                disabled={!isHead}
                value={newNik}
                onValueChange={setNewNik}
                placeholder="Kosongkan jika tidak mengubah NIK"
              />
            </FormField>

            {isHead ? (
              <div className="flex flex-wrap justify-between gap-2 pt-2">
                {member.relationship !== 'head' && member.is_active ? (
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => setDeactivateOpen(true)}
                  >
                    Nonaktifkan Anggota
                  </Button>
                ) : (
                  <span />
                )}
                <Button type="submit" loading={saving}>
                  {t('common.save')}
                </Button>
              </div>
            ) : null}
          </form>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={deactivateOpen}
        onOpenChange={setDeactivateOpen}
        variant="destructive"
        title={`Nonaktifkan ${member.full_name}?`}
        description="Anggota ini tidak lagi tercatat sebagai penghuni aktif rumah."
        confirmLabel="Nonaktifkan"
        loading={saving}
        onConfirm={handleDeactivate}
      />
    </div>
  );
}
