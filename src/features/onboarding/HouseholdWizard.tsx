import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/ui/phone-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { toAppError } from '@/lib/errors';
import {
  resubmitHousehold,
  submitHousehold,
  type Gender,
  type HouseholdOccupancy,
  type OnboardingMemberInput,
  type Relationship,
  type ResidencyStatus,
  type SubmittedHouseholdRecord,
} from './api';

export interface ClaimedUnitOption {
  unit_id: string;
  unit_label: string;
  rt_number: number;
}

const RELATIONSHIP_OPTIONS: Relationship[] = [
  'head',
  'husband',
  'wife',
  'child',
  'child_in_law',
  'grandchild',
  'parent',
  'parent_in_law',
  'sibling',
  'other_relative',
  'domestic_worker',
  'other',
];

function createEmptyMember(relationship: Relationship, fullName = ''): OnboardingMemberInput {
  return {
    full_name: fullName,
    relationship,
    gender: '',
    birth_date: '',
    phone: '',
    occupation: '',
    residency_status: 'permanent',
    nik: '',
  };
}

export function validateMembersStep(members: OnboardingMemberInput[]): string | null {
  if (members.length === 0) {
    return 'Minimal satu anggota keluarga (Kepala Keluarga) harus diisi.';
  }
  const heads = members.filter((m) => m.relationship === 'head');
  if (heads.length !== 1) {
    return 'Harus terdapat tepat 1 anggota berstatus Kepala Keluarga.';
  }
  for (const [idx, m] of members.entries()) {
    if (m.full_name.trim().length < 2) {
      return `Nama anggota ke-${idx + 1} minimal 2 huruf.`;
    }
    if (m.nik.trim() && !/^[0-9]{16}$/.test(m.nik.trim())) {
      return `NIK anggota "${m.full_name}" harus 16 digit angka.`;
    }
  }
  return null;
}

export function HouseholdWizard({
  claims,
  initialUnitId,
  defaultHeadName,
  existingHousehold,
  onCompleted,
}: {
  claims: ClaimedUnitOption[];
  initialUnitId?: string;
  defaultHeadName?: string;
  existingHousehold?: SubmittedHouseholdRecord | null;
  onCompleted: () => Promise<void> | void;
}) {
  const { t } = useTranslation();
  const isResubmit = existingHousehold?.status === 'rejected';

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [unitId, setUnitId] = useState<string>(
    existingHousehold?.unit_id ?? initialUnitId ?? claims[0]?.unit_id ?? '',
  );
  const [occupancy, setOccupancy] = useState<HouseholdOccupancy>(
    existingHousehold?.occupancy ?? 'owner',
  );
  const [moveInDate, setMoveInDate] = useState<string>(
    existingHousehold?.move_in_date ?? new Date().toISOString().slice(0, 10),
  );
  const [kkNumber, setKkNumber] = useState('');
  const [members, setMembers] = useState<OnboardingMemberInput[]>(() => {
    if (existingHousehold && existingHousehold.residents.length > 0) {
      return existingHousehold.residents.map((r) => ({
        full_name: r.full_name,
        relationship: r.relationship,
        gender: r.gender ?? '',
        birth_date: r.birth_date ?? '',
        phone: r.phone ?? '',
        occupation: r.occupation ?? '',
        residency_status: r.residency_status,
        nik: '',
      }));
    }
    return [createEmptyMember('head', defaultHeadName ?? '')];
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selectedUnit = claims.find((c) => c.unit_id === unitId);

  function updateMember(index: number, patch: Partial<OnboardingMemberInput>) {
    setMembers((prev) => prev.map((m, i) => (i === index ? { ...m, ...patch } : m)));
  }

  function handleNextStep1() {
    setError(null);
    if (!unitId) {
      setError('Pilih rumah terlebih dahulu.');
      return;
    }
    if (kkNumber.trim() && !/^[0-9]{16}$/.test(kkNumber.trim())) {
      setError('Nomor KK harus tepat 16 digit angka atau dikosongkan.');
      return;
    }
    setStep(2);
  }

  function handleNextStep2() {
    setError(null);
    const err = validateMembersStep(members);
    if (err) {
      setError(err);
      return;
    }
    setStep(3);
  }

  async function handleSubmit() {
    setError(null);
    const err = validateMembersStep(members);
    if (err) {
      setError(err);
      return;
    }

    setSubmitting(true);
    try {
      if (isResubmit && existingHousehold) {
        await resubmitHousehold({
          householdId: existingHousehold.id,
          occupancy,
          moveInDate,
          kkNumber,
          members,
        });
      } else {
        await submitHousehold({
          unitId,
          occupancy,
          moveInDate,
          kkNumber,
          members,
        });
      }
      toast.success('Data keluarga berhasil dikirim untuk verifikasi Ketua RT.');
      await onCompleted();
    } catch (e: unknown) {
      const appErr = toAppError(e);
      setError(t(appErr.messageKey, t('errors.unknown')));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {isResubmit && existingHousehold?.rejection_reason ? (
        <Alert variant="warning" title="Perlu perbaikan data keluarga">
          Alasan dari Ketua RT: <strong>{existingHousehold.rejection_reason}</strong>
        </Alert>
      ) : null}

      <div className="flex items-center gap-2 text-sm font-medium text-text-muted" aria-label="Langkah">
        <span className={step === 1 ? 'font-bold text-action' : undefined}>1. Data Hunian</span>
        <span>→</span>
        <span className={step === 2 ? 'font-bold text-action' : undefined}>2. Anggota Keluarga</span>
        <span>→</span>
        <span className={step === 3 ? 'font-bold text-action' : undefined}>3. Tinjau & Kirim</span>
      </div>

      {error ? (
        <Alert variant="danger" title="Periksa isian Anda">
          {error}
        </Alert>
      ) : null}

      {step === 1 ? (
        <Card>
          <CardHeader>
            <CardTitle>Langkah 1: Informasi Hunian</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <FormField label="Rumah yang dihubungkan" required>
              <Select value={unitId} onValueChange={setUnitId} disabled={isResubmit}>
                <SelectTrigger>
                  <SelectValue placeholder="Pilih rumah" />
                </SelectTrigger>
                <SelectContent>
                  {claims.map((c) => (
                    <SelectItem key={c.unit_id} value={c.unit_id}>
                      Rumah {c.unit_label} (RT {String(c.rt_number).padStart(2, '0')})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Status hunian" required>
              <Select
                value={occupancy}
                onValueChange={(v) => setOccupancy(v as HouseholdOccupancy)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="owner">Pemilik menempati</SelectItem>
                  <SelectItem value="tenant">Penyewa / Kontrak</SelectItem>
                  <SelectItem value="owner_family">Keluarga pemilik</SelectItem>
                  <SelectItem value="other">Lainnya</SelectItem>
                </SelectContent>
              </Select>
            </FormField>

            <FormField label="Tanggal mulai tinggal" required>
              <Input
                type="date"
                value={moveInDate}
                onChange={(e) => setMoveInDate(e.target.value)}
              />
            </FormField>

            <FormField
              label="Nomor Kartu Keluarga (16 digit)"
              hint="Opsional saat mendaftar. Disimpan terenkripsi dan hanya dapat dilihat Ketua RT dengan catatan audit."
            >
              <Input
                inputMode="numeric"
                maxLength={16}
                placeholder="16 digit angka (opsional)"
                value={kkNumber}
                onChange={(e) => setKkNumber(e.target.value.replace(/\D/g, '').slice(0, 16))}
                autoComplete="off"
                className="num tracking-wider"
              />
            </FormField>

            <Button type="button" size="lg" className="w-full" onClick={handleNextStep1}>
              {t('common.continue')}
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {step === 2 ? (
        <div className="space-y-4">
          {members.map((member, index) => (
            <Card key={index}>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-base">
                  {index === 0 ? 'Kepala Keluarga' : `Anggota Keluarga ${index + 1}`}
                </CardTitle>
                {index > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    aria-label={`Hapus anggota ${index + 1}`}
                    onClick={() => setMembers((prev) => prev.filter((_, i) => i !== index))}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-3">
                <FormField label="Nama lengkap" required>
                  <Input
                    value={member.full_name}
                    onChange={(e) => updateMember(index, { full_name: e.target.value })}
                    placeholder="Nama sesuai KTP/KK"
                  />
                </FormField>

                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label="Hubungan keluarga" required>
                    <Select
                      value={member.relationship}
                      disabled={index === 0}
                      onValueChange={(v) => updateMember(index, { relationship: v as Relationship })}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {RELATIONSHIP_OPTIONS.map((rel) => (
                          <SelectItem key={rel} value={rel}>
                            {t(`enums.relationship.${rel}`)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </FormField>

                  <FormField label="Jenis kelamin">
                    <Select
                      value={member.gender || 'unset'}
                      onValueChange={(v) =>
                        updateMember(index, { gender: v === 'unset' ? '' : (v as Gender) })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Pilih" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="unset">Belum diisi</SelectItem>
                        <SelectItem value="male">Laki-laki</SelectItem>
                        <SelectItem value="female">Perempuan</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormField>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label="Status tinggal">
                    <Select
                      value={member.residency_status}
                      onValueChange={(v) =>
                        updateMember(index, { residency_status: v as ResidencyStatus })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="permanent">Tetap</SelectItem>
                        <SelectItem value="contract">Kontrak</SelectItem>
                        <SelectItem value="staying_with">Ikut tinggal</SelectItem>
                        <SelectItem value="temporary">Sementara</SelectItem>
                      </SelectContent>
                    </Select>
                  </FormField>

                  <FormField label="Tanggal lahir">
                    <Input
                      type="date"
                      value={member.birth_date}
                      onChange={(e) => updateMember(index, { birth_date: e.target.value })}
                    />
                  </FormField>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label="Nomor WhatsApp / HP">
                    <PhoneInput
                      value={member.phone || null}
                      onValueChange={(v) => updateMember(index, { phone: v ?? '' })}
                    />
                  </FormField>

                  <FormField label="NIK (16 digit, opsional)">
                    <Input
                      inputMode="numeric"
                      maxLength={16}
                      value={member.nik}
                      onChange={(e) =>
                        updateMember(index, {
                          nik: e.target.value.replace(/\D/g, '').slice(0, 16),
                        })
                      }
                      autoComplete="off"
                      placeholder="16 digit angka"
                      className="num tracking-wider"
                    />
                  </FormField>
                </div>
              </CardContent>
            </Card>
          ))}

          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={() => setMembers((prev) => [...prev, createEmptyMember('child')])}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Tambah Anggota Keluarga</span>
          </Button>

          <div className="flex gap-2">
            <Button type="button" variant="outline" className="flex-1" onClick={() => setStep(1)}>
              {t('common.back')}
            </Button>
            <Button type="button" className="flex-1" onClick={handleNextStep2}>
              {t('common.continue')}
            </Button>
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <Card>
          <CardHeader>
            <CardTitle>Langkah 3: Tinjau & Kirim</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="space-y-2 rounded-[10px] border border-divider bg-surface-subtle p-4 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-text-muted">Rumah</dt>
                <dd className="font-semibold text-text">
                  {selectedUnit ? `${selectedUnit.unit_label} (RT 0${selectedUnit.rt_number})` : unitId}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-text-muted">Status hunian</dt>
                <dd className="font-semibold text-text">
                  {t(`enums.household_occupancy.${occupancy}`)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-text-muted">Mulai tinggal</dt>
                <dd className="num font-semibold text-text">{moveInDate}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-text-muted">Jumlah anggota</dt>
                <dd className="num font-semibold text-text">{members.length} orang</dd>
              </div>
            </dl>

            <ul className="space-y-1 text-sm text-text">
              {members.map((m, i) => (
                <li key={i} className="flex justify-between border-b border-divider py-1.5">
                  <span>{m.full_name}</span>
                  <span className="text-text-muted">{t(`enums.relationship.${m.relationship}`)}</span>
                </li>
              ))}
            </ul>

            <div className="flex gap-2">
              <Button type="button" variant="outline" className="flex-1" onClick={() => setStep(2)}>
                {t('common.back')}
              </Button>
              <Button
                type="button"
                size="lg"
                className="flex-1"
                loading={submitting}
                onClick={handleSubmit}
              >
                Kirim ke Ketua RT
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
