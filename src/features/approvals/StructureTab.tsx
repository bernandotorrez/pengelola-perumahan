import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { toAppError } from '@/lib/errors';
import { RoleNamesCard } from './RoleNamesCard';
import { applyPaguyubanStructure, PAGUYUBAN_HEAD_NAME, PAGUYUBAN_ROLES } from './structure';

/** Peran & Akses → Struktur & jabatan: one-click paguyuban board plus renaming the system roles. */
export function StructureTab() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [applying, setApplying] = useState(false);

  async function handleApply() {
    setApplying(true);
    try {
      const result = await applyPaguyubanStructure();
      await queryClient.invalidateQueries();
      toast.success(
        result.created > 0 || result.renamed
          ? `Struktur paguyuban disiapkan: ${result.created} jabatan baru dibuat${result.renamed ? `, "Ketua RW" kini tampil sebagai "${PAGUYUBAN_HEAD_NAME}"` : ''}.`
          : 'Struktur paguyuban sudah lengkap, tidak ada yang perlu ditambah.',
      );
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setApplying(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Struktur pengurus paguyuban</CardTitle>
          <p className="text-sm text-text-muted">
            Perumahan yang dikelola paguyuban tidak memakai RW. Tombol di bawah menampilkan &ldquo;Ketua RW&rdquo; sebagai &ldquo;
            {PAGUYUBAN_HEAD_NAME}&rdquo; di seluruh aplikasi dan membuat jabatan pendamping sebagai peran kustom. Ketua RT tetap ada.
          </p>
        </CardHeader>
        <CardContent className="space-y-3">
          <ul className="divide-y divide-divider rounded-xl border border-divider">
            <li className="px-3 py-2.5">
              <p className="font-semibold text-text">{PAGUYUBAN_HEAD_NAME}</p>
              <p className="text-sm text-text-muted">Nama baru untuk peran sistem Ketua RW. Hak aksesnya sama.</p>
            </li>
            {PAGUYUBAN_ROLES.map((role) => (
              <li key={role.name} className="px-3 py-2.5">
                <p className="font-semibold text-text">{role.name}</p>
                <p className="text-sm text-text-muted">{role.description}</p>
              </li>
            ))}
          </ul>
          <Alert variant="info">
            Jabatan baru belum dipegang siapa pun. Tetapkan orangnya di tab Penugasan. Nama yang sudah Anda ubah sendiri dan jabatan dengan nama yang sama
            tidak ditimpa, jadi tombol ini aman ditekan ulang.
          </Alert>
          <Button type="button" loading={applying} onClick={() => void handleApply()}>
            Terapkan struktur paguyuban
          </Button>
        </CardContent>
      </Card>
      <RoleNamesCard />
    </div>
  );
}
