import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { toAppError } from '@/lib/errors';
import { getRoleLabels, setRoleLabels } from './api';

const RENAMEABLE: Array<{ role: string; fallback: string }> = [
  { role: 'ketua_rw', fallback: 'Ketua Paguyuban' },
  { role: 'ketua_rt', fallback: 'Ketua RT' },
  { role: 'bendahara', fallback: 'Bendahara' },
  { role: 'sekretaris', fallback: 'Sekretaris' },
  { role: 'koordinator_security', fallback: 'Koordinator Security' },
  { role: 'security', fallback: 'Security' },
];

/** How this estate calls its roles ("Ketua Paguyuban" → "Ketua Umum"). Only the name changes, not the access. */
export function RoleNamesCard() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const labelsQuery = useQuery({ queryKey: ['approvals', 'role-labels'], queryFn: getRoleLabels });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const current = labelsQuery.data ?? {};

  async function handleSave() {
    setSaving(true);
    try {
      const changed: Record<string, string> = {};
      for (const { role, fallback } of RENAMEABLE) {
        const value = (draft[role] ?? current[role] ?? fallback).trim();
        // The default name means "no override".
        changed[role] = value === fallback ? '' : value;
      }
      await setRoleLabels(changed);
      toast.success('Nama jabatan disimpan.');
      setDraft({});
      await queryClient.invalidateQueries({ queryKey: ['approvals'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Nama jabatan</CardTitle>
        <p className="text-sm text-text-muted">
          Ubah nama peran sesuai perumahan Anda, misalnya &ldquo;Ketua Paguyuban&rdquo; menjadi &ldquo;Ketua Umum&rdquo;. Hanya nama
          yang berganti; hak akses peran tetap sama. Jabatan lain, seperti Wakil Ketua, dibuat di Manajemen Peran sebagai peran kustom.
        </p>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          {RENAMEABLE.map(({ role, fallback }) => (
            <FormField key={role} label={`Peran sistem: ${fallback}`}>
              <Input
                aria-label={`Nama untuk ${fallback}`}
                value={draft[role] ?? current[role] ?? fallback}
                onChange={(e) => setDraft((prev) => ({ ...prev, [role]: e.target.value }))}
                maxLength={40}
              />
            </FormField>
          ))}
        </div>
        <Button type="button" size="sm" loading={saving} onClick={() => void handleSave()}>
          Simpan nama jabatan
        </Button>
      </CardContent>
    </Card>
  );
}

