import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Plus, UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { NIKInput } from '@/components/ui/nik-input';
import { PhoneInput } from '@/components/ui/phone-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import type { Database } from '@/lib/database.types';
import { toAppError } from '@/lib/errors';
import {
  getMyFamilyBundle,
  updateVotingDelegate,
  upsertHouseholdMember,
} from './api';

type Relationship = Database['public']['Enums']['relationship'];

export function FamilyPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  const householdId = claims?.household_id ?? '';
  const isHead = claims?.is_household_head ?? false;

  const familyQuery = useQuery({
    queryKey: ['family', householdId],
    queryFn: () => getMyFamilyBundle(householdId),
    enabled: Boolean(householdId),
  });

  const [addOpen, setAddOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRel, setNewRel] = useState<Relationship>('child');
  const [newGender, setNewGender] = useState<'' | 'male' | 'female'>('');
  const [newBirth, setNewBirth] = useState('');
  const [newPhone, setNewPhone] = useState<string | null>(null);
  const [newNik, setNewNik] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    if (!householdId || newName.trim().length < 2) {
      toast.error('Nama anggota minimal 2 huruf.');
      return;
    }
    if (newNik && !/^[0-9]{16}$/.test(newNik)) {
      toast.error(t('identity.invalid_format'));
      return;
    }
    setSaving(true);
    try {
      await upsertHouseholdMember(householdId, {
        full_name: newName.trim(),
        relationship: newRel,
        gender: newGender || undefined,
        birth_date: newBirth || undefined,
        phone: newPhone ?? undefined,
        ...(newNik ? { nik: newNik } : {}),
      });
      toast.success('Anggota keluarga ditambahkan.');
      setAddOpen(false);
      setNewName('');
      setNewBirth('');
      setNewPhone(null);
      setNewNik('');
      void queryClient.invalidateQueries({ queryKey: ['family', householdId] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelegateChange(val: string) {
    if (!householdId) return;
    try {
      await updateVotingDelegate(householdId, val === 'none' ? null : val);
      toast.success('Penerima delegasi voting diperbarui.');
      void queryClient.invalidateQueries({ queryKey: ['family', householdId] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    }
  }

  if (!householdId) {
    return (
      <div className="space-y-6">
        <PageHeader title="Keluarga" />
        <EmptyState
          icon={<Users className="h-6 w-6" aria-hidden="true" />}
          title="Belum terhubung dengan keluarga"
          description="Jika Anda pengurus non-penghuni atau belum menghubungkan rumah, gunakan kode undangan rumah Anda."
        />
      </div>
    );
  }

  const bundle = familyQuery.data;
  const activeResidents = (bundle?.residents ?? []).filter((r) => r.is_active);
  const delegateCandidates = activeResidents.filter((r) => {
    if (r.relationship === 'head') return false;
    if (!r.birth_date) return true;
    const birth = new Date(r.birth_date);
    const cutoff = new Date();
    cutoff.setFullYear(cutoff.getFullYear() - 17);
    return birth <= cutoff;
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Keluarga & Penghuni"
        subtitle={
          bundle
            ? `Rumah ${bundle.household.unit_label} · RT ${String(bundle.household.rt_number).padStart(2, '0')}`
            : undefined
        }
        actions={
          isHead ? (
            <div className="flex flex-wrap gap-2">
              <Link
                to="/keluarga/undang"
                className="focus-ring inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-border-control bg-surface px-3 py-1.5 text-sm font-semibold text-text no-underline hover:bg-surface-subtle"
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                <span>Undang Akun Anggota</span>
              </Link>
              <Button type="button" size="sm" onClick={() => setAddOpen(true)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Tambah Anggota</span>
              </Button>
            </div>
          ) : null
        }
      />

      {familyQuery.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !bundle ? (
        <EmptyState title="Data keluarga tidak ditemukan" />
      ) : (
        <>
          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>Ringkasan Kartu Keluarga</CardTitle>
                <StatusBadge domain="household" value={bundle.household.status} />
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm sm:grid-cols-3">
              <div>
                <span className="block text-text-muted">Status hunian</span>
                <strong className="text-text">
                  {t(`enums.household_occupancy.${bundle.household.occupancy}`)}
                </strong>
              </div>
              <div>
                <span className="block text-text-muted">No. KK tersamar</span>
                <strong className="num text-text">
                  {bundle.household.kk_number_masked ?? 'Belum diisi'}
                </strong>
              </div>
              <div>
                <span className="block text-text-muted">Jumlah anggota aktif</span>
                <strong className="num text-text">{activeResidents.length} orang</strong>
              </div>
            </CardContent>
          </Card>

          {isHead ? (
            <Card>
              <CardHeader>
                <CardTitle>Delegasi Suara Voting</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <p className="text-sm text-text-muted">
                  Anda dapat menunjuk satu anggota keluarga dewasa (≥ 17 tahun) untuk mewakili suara
                  rumah pada voting warga.
                </p>
                <Select
                  value={bundle.household.voting_delegate_resident_id ?? 'none'}
                  onValueChange={handleDelegateChange}
                >
                  <SelectTrigger aria-label="Pilih delegasi voting">
                    <SelectValue placeholder="Tidak ada delegasi" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Hanya Kepala Keluarga</SelectItem>
                    {delegateCandidates.map((m) => (
                      <SelectItem key={m.id} value={m.id}>
                        {m.full_name} ({t(`enums.relationship.${m.relationship}`)})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </CardContent>
            </Card>
          ) : null}

          <div className="space-y-3">
            <h2 className="text-base font-bold text-text">Daftar Anggota Keluarga</h2>
            {activeResidents.map((member) => (
              <Card key={member.id}>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="space-y-1">
                    <p className="font-semibold text-text">
                      {member.full_name}{' '}
                      <span className="text-xs font-normal text-text-muted">
                        ({t(`enums.relationship.${member.relationship}`)})
                      </span>
                    </p>
                    <p className="num text-xs text-text-muted">
                      NIK: {member.nik_masked ?? 'Belum diisi'} ·{' '}
                      {member.user_id ? 'Akun terhubung' : 'Belum punya akun'}
                    </p>
                  </div>
                  <Link
                    to="/keluarga/anggota/$id"
                    params={{ id: member.id }}
                    className="focus-ring inline-flex min-h-[40px] items-center rounded-[10px] border border-border-control bg-surface px-3 py-1.5 text-sm font-semibold text-text no-underline hover:bg-surface-subtle"
                  >
                    Detail
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>

          {!isHead ? (
            <Alert variant="info" title="Akses anggota keluarga">
              Hanya Kepala Keluarga atau Ketua RT yang dapat menambah anggota atau mengirim undangan
              akun.
            </Alert>
          ) : null}
        </>
      )}

      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Tambah Anggota Keluarga</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAddMember} className="space-y-4">
            <FormField label="Nama lengkap" required>
              <Input value={newName} onChange={(e) => setNewName(e.target.value)} required />
            </FormField>
            <FormField label="Hubungan" required>
              <Select value={newRel} onValueChange={(v) => setNewRel(v as Relationship)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="husband">Suami</SelectItem>
                  <SelectItem value="wife">Istri</SelectItem>
                  <SelectItem value="child">Anak</SelectItem>
                  <SelectItem value="parent">Orang tua</SelectItem>
                  <SelectItem value="other_relative">Famili lain</SelectItem>
                  <SelectItem value="domestic_worker">Asisten rumah tangga</SelectItem>
                  <SelectItem value="other">Lainnya</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Jenis kelamin">
                <Select
                  value={newGender || 'unset'}
                  onValueChange={(v) =>
                    setNewGender(v === 'unset' ? '' : (v as 'male' | 'female'))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="unset">Belum diisi</SelectItem>
                    <SelectItem value="male">Laki-laki</SelectItem>
                    <SelectItem value="female">Perempuan</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Tanggal lahir">
                <Input
                  type="date"
                  value={newBirth}
                  onChange={(e) => setNewBirth(e.target.value)}
                />
              </FormField>
            </div>
            <FormField label="Nomor WhatsApp / HP">
              <PhoneInput value={newPhone} onValueChange={setNewPhone} />
            </FormField>
            <FormField label="NIK (16 digit, opsional)">
              <NIKInput value={newNik} onValueChange={setNewNik} placeholder="16 digit angka" />
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" loading={saving}>
                {t('common.save')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
