import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField } from '@/components/ui/form-field';
import { MoneyInput } from '@/components/ui/money-input';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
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
  ROLE_LABEL,
  SUBJECTS,
  describeRange,
  draftIsValid,
  rolesFor,
  toDraft,
  toRanges,
  type DraftRange,
} from './matrix';

type SubjectMeta = (typeof SUBJECTS)[number];

function RoleSelect({
  label,
  roles,
  value,
  exclude,
  allowNone,
  disabled,
  onChange,
}: {
  label: string;
  roles: ApproverRole[];
  value: ApproverRole | '';
  exclude?: ApproverRole | '';
  allowNone: string;
  disabled?: boolean;
  onChange: (role: ApproverRole | '') => void;
}) {
  return (
    <select
      aria-label={label}
      className="sp-field min-h-[44px] w-full"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as ApproverRole | '')}
    >
      <option value="">{allowNone}</option>
      {roles.filter((r) => r !== exclude).map((r) => (
        <option key={r} value={r}>
          {ROLE_LABEL[r]}
        </option>
      ))}
    </select>
  );
}

function SubjectCard({
  meta,
  data,
  canEdit,
}: {
  meta: SubjectMeta;
  data: ApprovalMatrixSubject;
  canEdit: boolean;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<DraftRange[]>(() => toDraft(data.ranges));
  const [saving, setSaving] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const ranges = toRanges(draft);
  const valid = draftIsValid(draft);

  function patch(index: number, change: Partial<DraftRange>) {
    setDraft((prev) => prev.map((row, i) => (i === index ? { ...row, ...change } : row)));
  }

  function setLevel(index: number, level: 0 | 1, role: ApproverRole | '') {
    setDraft((prev) =>
      prev.map((row, i) => {
        if (i !== index) return row;
        const levels = [...row.levels];
        if (level === 0) {
          // No first approver means nobody at all.
          if (role === '') return { ...row, levels: [] };
          levels[0] = role;
          if (levels[1] === role) levels.pop();
          return { ...row, levels };
        }
        if (role === '') levels.splice(1);
        else levels[1] = role;
        return { ...row, levels };
      }),
    );
  }

  function addRange() {
    setDraft((prev) => {
      const last = prev[prev.length - 1];
      if (!last) return prev;
      const lastFrom = toRanges(prev)[prev.length - 1]?.amount_from ?? 0;
      const rows = prev.slice(0, -1);
      return [...rows, { to: lastFrom + 999_999, levels: [...last.levels] }, { to: null, levels: [...last.levels] }];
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
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FormField label="Tingkat 1">
                      <RoleSelect
                        label={`${meta.title} rentang ${n} tingkat 1`}
                        roles={rolesFor(meta.id)}
                        value={row.levels[0] ?? ''}
                        allowNone="Tanpa persetujuan"
                        onChange={(role) => setLevel(i, 0, role)}
                      />
                    </FormField>
                    <FormField label="Tingkat 2 (opsional)">
                      <RoleSelect
                        label={`${meta.title} rentang ${n} tingkat 2`}
                        roles={rolesFor(meta.id)}
                        value={row.levels[1] ?? ''}
                        exclude={row.levels[0] ?? ''}
                        allowNone="Tidak ada"
                        disabled={row.levels.length === 0}
                        onChange={(role) => setLevel(i, 1, role)}
                      />
                    </FormField>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}

        <div className="space-y-1 rounded-xl bg-surface-subtle p-3 text-sm">
          <p className="font-medium text-text">Ringkasan</p>
          <ul className="space-y-0.5 text-text-muted">
            {ranges.map((range, i) => (
              <li key={i}>{describeRange(range, meta.hasAmount)}</li>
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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Matriks Persetujuan"
        subtitle="Atur siapa yang harus menyetujui apa, dan di atas nominal berapa. Aturan dijalankan oleh sistem dan setiap perubahan dicatat."
      />
      {canEdit ? null : (
        <Alert variant="info" title="Hanya Super Admin yang dapat mengubah matriks. Anda dapat melihat aturan yang berlaku." />
      )}
      {matrixQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : matrixQuery.isError || !matrixQuery.data ? (
        <Alert variant="danger" title="Matriks tidak dapat dimuat." />
      ) : (
        <div className="space-y-4">
          {SUBJECTS.map((meta) => {
            const data = matrixQuery.data[meta.id];
            return data ? (
              <SubjectCard key={`${meta.id}-${JSON.stringify(data)}`} meta={meta} data={data} canEdit={canEdit} />
            ) : null;
          })}
        </div>
      )}
    </div>
  );
}
