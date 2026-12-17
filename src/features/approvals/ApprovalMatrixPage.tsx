import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField } from '@/components/ui/form-field';
import { MoneyInput } from '@/components/ui/money-input';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { listEstateRoles, type EstateRole } from '@/features/rbac/api';
import { toAppError } from '@/lib/errors';
import { formatRupiah } from '@/lib/format';
import { hasRole } from '@/lib/permissions';
import {
  getApprovalMatrix,
  resetApprovalRules,
  setApprovalRules,
  type ApprovalMatrixSubject,
  type ApproverRole,
} from './api';
import {
  SUBJECTS,
  approverOptions,
  describeRange,
  draftIsValid,
  toDraft,
  toRanges,
  type DraftRange,
} from './matrix';

type SubjectMeta = (typeof SUBJECTS)[number];

/** Mirrors private.approval_max_levels() in the database. */
const MAX_LEVELS = 8;

function LevelPicker({
  label,
  options,
  selected,
  blocked,
  onToggle,
  idPrefix,
}: {
  label: string;
  options: Array<{ ref: string; name: string }>;
  selected: string[];
  blocked: string[];
  onToggle: (ref: string, checked: boolean) => void;
  idPrefix: string;
}) {
  return (
    <fieldset aria-label={label} className="space-y-2">
      <legend className="text-sm font-medium text-text">{label}</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {options.map((opt) => {
          const id = `${idPrefix}-${opt.ref}`;
          return (
            <div key={opt.ref} className="flex items-center gap-2 text-sm">
              <Checkbox
                id={id}
                checked={selected.includes(opt.ref)}
                disabled={blocked.includes(opt.ref)}
                onCheckedChange={(next) => onToggle(opt.ref, next === true)}
              />
              <label htmlFor={id} className="cursor-pointer">
                {opt.name}
              </label>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

function SubjectCard({
  meta,
  data,
  canEdit,
  customRoles,
}: {
  meta: SubjectMeta;
  data: ApprovalMatrixSubject;
  canEdit: boolean;
  customRoles: EstateRole[];
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<DraftRange[]>(() => toDraft(data.ranges));
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const roleName = (role: ApproverRole) => t(`enums.app_role.${role}`);
  const options = useMemo(
    () => approverOptions(meta.id, (r) => t(`enums.app_role.${r}`), customRoles),
    [meta.id, customRoles, t],
  );
  // Names come from the saved matrix too, so a read-only viewer sees custom role names.
  const names = useMemo(() => {
    const map = new Map<string, string>();
    for (const range of data.ranges) for (const refs of range.levels) for (const a of refs) map.set(a.ref, a.name);
    for (const o of options) map.set(o.ref, o.name);
    return map;
  }, [data.ranges, options]);
  const nameOf = (ref: string) => names.get(ref) ?? (ref.startsWith('custom:') ? 'Peran kustom' : roleName(ref as ApproverRole));

  const ranges = toRanges(draft);
  const valid = draftIsValid(draft);

  function patch(index: number, change: Partial<DraftRange>) {
    setDraft((prev) => prev.map((row, i) => (i === index ? { ...row, ...change } : row)));
  }

  function toggle(index: number, level: number, ref: string, checked: boolean) {
    setDraft((prev) =>
      prev.map((row, i) => {
        if (i !== index) return row;
        const levels = row.levels.map((refs) => [...refs]);
        while (levels.length <= level) levels.push([]);
        const refs = levels[level] ?? [];
        levels[level] = checked ? [...refs.filter((r) => r !== ref), ref] : refs.filter((r) => r !== ref);
        // No first-level approver means nobody at all; an emptied level is dropped and the later ones move up.
        if ((levels[0] ?? []).length === 0) return { ...row, levels: [] };
        return { ...row, levels: levels.filter((l) => l.length > 0) };
      }),
    );
  }

  function addRange() {
    setDraft((prev) => {
      const last = prev[prev.length - 1];
      if (!last) return prev;
      const lastFrom = toRanges(prev)[prev.length - 1]?.amount_from ?? 0;
      const rows = prev.slice(0, -1);
      return [
        ...rows,
        { to: lastFrom + 999_999, levels: last.levels.map((refs) => [...refs]) },
        { to: null, levels: last.levels.map((refs) => [...refs]) },
      ];
    });
  }

  function removeLastRange() {
    setDraft((prev) => {
      if (prev.length < 2) return prev;
      const rows = prev.slice(0, -1);
      const last = rows[rows.length - 1];
      return last ? [...rows.slice(0, -1), { ...last, to: null }] : rows;
    });
  }

  async function handleSave() {
    setSaving(true);
    try {
      await setApprovalRules(meta.id, ranges);
      toast.success(`Matriks ${meta.title.toLowerCase()} disimpan.`);
      await queryClient.invalidateQueries({ queryKey: ['approvals', 'matrix'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  async function handleReset() {
    setSaving(true);
    try {
      await resetApprovalRules(meta.id);
      toast.success(`Matriks ${meta.title.toLowerCase()} dikembalikan ke bawaan.`);
      setConfirmReset(false);
      await queryClient.invalidateQueries({ queryKey: ['approvals', 'matrix'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <CardTitle className="text-base">{meta.title}</CardTitle>
          {data.is_default ? (
            <span className="rounded-full bg-surface-subtle px-2.5 py-0.5 text-xs font-semibold text-text-muted">
              Bawaan sistem
            </span>
          ) : (
            <span className="rounded-full bg-info-soft px-2.5 py-0.5 text-xs font-semibold text-info-text">
              Diatur pengurus
            </span>
          )}
        </div>
        <p className="text-sm text-text-muted">{meta.hint}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {canEdit ? (
          <ul className="space-y-3">
            {draft.map((row, i) => {
              const range = ranges[i];
              const isLast = i === draft.length - 1;
              const n = i + 1;
              const filled = row.levels.filter((refs) => refs.length > 0).length;
              // One picker per filled level, plus one empty picker to add the next level.
              const pickers = Math.min(Math.max(filled + 1, 1), MAX_LEVELS);
              return (
                <li key={i} className="space-y-3 rounded-xl border border-divider p-3">
                  {meta.hasAmount ? (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <p className="self-end text-sm font-medium text-text">
                        {isLast ? 'Mulai ' : 'Dari '}
                        {formatRupiah(range?.amount_from ?? 0)}
                        {isLast ? '' : ' sampai'}
                      </p>
                      {isLast ? null : (
                        <FormField label="Batas atas">
                          <MoneyInput
                            aria-label={`${meta.title} rentang ${n} batas atas`}
                            value={row.to}
                            onValueChange={(v) => patch(i, { to: v })}
                          />
                        </FormField>
                      )}
                    </div>
                  ) : null}
                  {Array.from({ length: filled === 0 ? 1 : pickers }, (_, level) => {
                    const others = row.levels.flatMap((refs, k) => (k === level ? [] : refs));
                    return (
                      <div key={level} className="space-y-1">
                        <LevelPicker
                          label={`${meta.title} rentang ${n} tingkat ${level + 1}${level === 0 ? '' : ' (opsional)'}`}
                          idPrefix={`${meta.id}-${n}-l${level + 1}`}
                          options={
                            // An older rule may still name Admin Sistem: keep it visible so it can be taken out.
                            row.levels.some((refs) => refs.includes('super_admin'))
                              ? [...options, { ref: 'super_admin', name: roleName('super_admin') }]
                              : options
                          }
                          selected={row.levels[level] ?? []}
                          blocked={others}
                          onToggle={(ref, checked) => toggle(i, level, ref, checked)}
                        />
                        {level === 0 ? (
                          <p className="text-xs text-text-muted">
                            Kosongkan semua pilihan bila tidak perlu persetujuan. Bila memilih lebih dari satu, salah satunya cukup.
                          </p>
                        ) : null}
                        {level === filled && filled > 0 && filled < MAX_LEVELS ? (
                          <p className="text-xs text-text-muted">
                            Pilih penyetuju untuk menambah tingkat {level + 1}. Setiap penyetuju hanya boleh muncul di satu tingkat.
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </li>
              );
            })}
          </ul>
        ) : null}

        <div className="space-y-1 rounded-xl bg-surface-subtle p-3 text-sm">
          <p className="font-medium text-text">Ringkasan</p>
          <ul className="space-y-0.5 text-text-muted">
            {ranges.map((range, i) => (
              <li key={i}>{describeRange(range, meta.hasAmount, nameOf)}</li>
            ))}
          </ul>
        </div>

        {canEdit ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              loading={saving}
              disabled={!valid}
              aria-label={`Simpan matriks ${meta.title}`}
              onClick={() => void handleSave()}
            >
              Simpan
            </Button>
            {meta.hasAmount ? (
              <>
                <Button type="button" size="sm" variant="outline" onClick={addRange} aria-label={`Tambah rentang ${meta.title}`}>
                  Tambah rentang
                </Button>
                {draft.length > 1 ? (
                  <Button type="button" size="sm" variant="ghost" onClick={removeLastRange} aria-label={`Hapus rentang terakhir ${meta.title}`}>
                    Hapus rentang terakhir
                  </Button>
                ) : null}
              </>
            ) : null}
            {data.is_default ? null : (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                aria-label={`Kembalikan ke bawaan ${meta.title}`}
                onClick={() => setConfirmReset(true)}
              >
                Kembalikan ke bawaan
              </Button>
            )}
          </div>
        ) : null}
      </CardContent>

      <ConfirmDialog
        open={confirmReset}
        onOpenChange={(next) => {
          if (!saving) setConfirmReset(next);
        }}
        title="Kembalikan ke bawaan?"
        description={`Aturan ${meta.title.toLowerCase()} yang Anda atur dihapus dan perilaku bawaan sistem berlaku lagi.`}
        confirmLabel="Kembalikan"
        loading={saving}
        onConfirm={() => void handleReset()}
      />
    </Card>
  );
}

export function ApprovalMatrixPage() {
  const { claims } = useAuth();
  const canEdit = hasRole(claims, 'super_admin');
  const matrixQuery = useQuery({ queryKey: ['approvals', 'matrix'], queryFn: getApprovalMatrix });
  // Only the Super Admin can read the custom roles; everyone else sees the names saved in the matrix.
  const customRolesQuery = useQuery({
    queryKey: ['rbac', 'estate-roles'],
    queryFn: listEstateRoles,
    enabled: canEdit,
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Matriks Persetujuan"
        subtitle="Atur siapa yang harus menyetujui apa, dan di atas nominal berapa. Aturan dijalankan oleh sistem dan setiap perubahan dicatat."
      />
      {canEdit ? null : (
        <Alert variant="info" title="Hanya Super Admin yang dapat mengubah matriks. Anda dapat melihat aturan yang berlaku." />
      )}
      {canEdit ? (
        <Alert variant="info" title="Nama jabatan diatur di Peran & Akses">
          Mengganti nama jabatan dan menyiapkan struktur pengurus paguyuban dilakukan di{' '}
          <Link to="/admin/pengaturan/peran" className="font-semibold underline">
            Pengaturan → Peran & Akses → Struktur & Jabatan
          </Link>
          .
        </Alert>
      ) : null}
      {matrixQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : matrixQuery.isError || !matrixQuery.data ? (
        <Alert variant="danger" title="Matriks tidak dapat dimuat." />
      ) : (
        <div className="space-y-4">
          {SUBJECTS.map((meta) => {
            const data = matrixQuery.data[meta.id];
            return data ? (
              <SubjectCard
                key={`${meta.id}-${JSON.stringify(data)}`}
                meta={meta}
                data={data}
                canEdit={canEdit}
                customRoles={customRolesQuery.data ?? []}
              />
            ) : null;
          })}
        </div>
      )}
    </div>
  );
}
