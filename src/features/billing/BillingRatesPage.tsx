import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowLeft, CalendarPlus, CheckCircle2, Plus } from '@/components/icons';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { MoneyInput } from '@/components/ui/money-input';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { InstallmentSettingsCard } from './InstallmentSettingsCard';
import { IssueScheduleCard } from './IssueScheduleCard';
import {
  generateMonthlyBills,
  listBillingComponents,
  listBillingRates,
  setBillingRates,
  upsertBillingComponent,
} from './api';

function currentJakartaMonthStart(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${y}-${m}`;
}

interface DraftComponent {
  key: number;
  name: string;
  amount: number | null;
}

export function BillingRatesPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  const estateId = claims?.estate_id ?? '';

  const componentsQuery = useQuery({
    queryKey: ['billing', 'components'],
    queryFn: listBillingComponents,
  });
  const ratesQuery = useQuery({
    queryKey: ['billing', 'rates'],
    queryFn: listBillingRates,
  });

  const [effectiveMonth, setEffectiveMonth] = useState(currentJakartaMonthStart());
  const [note, setNote] = useState('');
  const [edited, setEdited] = useState<Record<string, number | null>>({});
  const [renamed, setRenamed] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<DraftComponent[]>([]);
  const [nextDraftKey, setNextDraftKey] = useState(1);
  const [saving, setSaving] = useState(false);
  const [toDeactivate, setToDeactivate] = useState<{ id: string; name: string } | null>(null);
  const [deactivating, setDeactivating] = useState(false);

  const [genMonth, setGenMonth] = useState(currentJakartaMonthStart());
  const [generating, setGenerating] = useState(false);

  const components = useMemo(() => componentsQuery.data ?? [], [componentsQuery.data]);
  const rates = useMemo(() => ratesQuery.data ?? [], [ratesQuery.data]);
  const active = components.filter((c) => c.is_active);
  const inactive = components.filter((c) => !c.is_active);
  const names = useMemo(() => new Map(components.map((c) => [c.id, c.name])), [components]);

  /** The rate in force for a component at the selected month (what the form starts from). */
  function rateAt(componentId: string): number | null {
    const from = `${effectiveMonth}-01`;
    const row = rates
      .filter((r) => r.component_id === componentId && r.effective_from <= from)
      .sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0];
    return row ? row.amount : null;
  }

  function amountOf(componentId: string): number | null {
    return componentId in edited ? (edited[componentId] ?? null) : rateAt(componentId);
  }

  const total =
    active.reduce((sum, c) => sum + (amountOf(c.id) ?? 0), 0) +
    drafts.reduce((sum, d) => sum + (d.amount ?? 0), 0);

  const rowsValid =
    active.every((c) => (amountOf(c.id) ?? 0) > 0) &&
    drafts.every((d) => d.name.trim().length >= 2 && (d.amount ?? 0) > 0) &&
    active.length + drafts.length > 0;

  const history = useMemo(() => {
    const groups = new Map<string, typeof rates>();
    for (const r of rates) {
      groups.set(r.effective_from, [...(groups.get(r.effective_from) ?? []), r]);
    }
    // For each change date: the rows set that day, and the full IPL in force from that day
    // (the latest rate of every component, not only the ones changed).
    const componentIds = [...new Set(rates.map((r) => r.component_id))];
    const fullTotalAt = (from: string) =>
      componentIds.reduce((sum, id) => {
        const latest = rates
          .filter((r) => r.component_id === id && r.effective_from <= from)
          .sort((a, b) => b.effective_from.localeCompare(a.effective_from))[0];
        return sum + (latest?.amount ?? 0);
      }, 0);
    return [...groups.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([from, group]) => ({ from, group, fullTotal: fullTotalAt(from) }));
  }, [rates]);

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ['billing', 'components'] });
    void queryClient.invalidateQueries({ queryKey: ['billing', 'rates'] });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!rowsValid || !effectiveMonth) return;
    setSaving(true);
    const created: Array<{ key: number; id: string; amount: number }> = [];
    try {
      for (const c of active) {
        const name = (renamed[c.id] ?? c.name).trim();
        if (name !== c.name) await upsertBillingComponent({ id: c.id, name });
      }
      for (const d of drafts) {
        const id = await upsertBillingComponent({ name: d.name.trim() });
        created.push({ key: d.key, id, amount: d.amount ?? 0 });
      }
      await setBillingRates({
        effectiveFrom: `${effectiveMonth}-01`,
        items: [
          ...active.map((c) => ({ componentId: c.id, amount: amountOf(c.id) ?? 0 })),
          ...created.map((c) => ({ componentId: c.id, amount: c.amount })),
        ],
        note,
      });
      toast.success(t('billing.components.saved'));
      setNote('');
      setEdited({});
      setRenamed({});
      setDrafts([]);
      refresh();
    } catch (err: unknown) {
      // Components created before the failure now exist: show them as normal rows that keep the
      // typed amount, instead of leaving duplicates in the draft list.
      if (created.length > 0) {
        setDrafts((prev) => prev.filter((d) => !created.some((c) => c.key === d.key)));
        setEdited((prev) => ({
          ...prev,
          ...Object.fromEntries(created.map((c) => [c.id, c.amount])),
        }));
      }
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
      refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(id: string, isActive: boolean) {
    try {
      await upsertBillingComponent({ id, isActive });
      refresh();
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    }
  }

  async function handleGenerateBills() {
    if (!estateId || !genMonth) return;
    setGenerating(true);
    try {
      const count = await generateMonthlyBills(estateId, `${genMonth}-01`);
      toast.success(
        count > 0
          ? `${count} tagihan IPL periode ${genMonth} berhasil diterbitkan.`
          : `Tidak ada tagihan baru untuk periode ${genMonth}: semua rumah sudah ditagih atau dikecualikan dari semua komponen.`,
      );
      void queryClient.invalidateQueries({ queryKey: ['billing'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setGenerating(false);
    }
  }

  function addDraft() {
    setDrafts((prev) => [...prev, { key: nextDraftKey, name: '', amount: null }]);
    setNextDraftKey((k) => k + 1);
  }

  function updateDraft(key: number, patch: Partial<DraftComponent>) {
    setDrafts((prev) => prev.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  }

  const loading = componentsQuery.isLoading || ratesQuery.isLoading;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Button asChild variant="ghost" size="sm">
          <Link to="/admin/tagihan">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Kembali ke Daftar Tagihan</span>
          </Link>
        </Button>
      </div>

      <PageHeader
        title="Tarif & Penerbitan Tagihan IPL"
        subtitle="Atur komponen dan nominal IPL bulanan serta terbitkan tagihan per periode secara idempoten."
      />

      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to="/admin/tagihan/pengecualian">{t('billing.components.linkExemptions')}</Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link to="/admin/tagihan/komponen">{t('billing.components.linkReport')}</Link>
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('billing.components.detailTitle')}</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="h-40 w-full" />
            ) : (
              <form onSubmit={handleSave} className="space-y-4">
                <p className="text-sm text-text-muted">{t('billing.components.detailHint')}</p>

                <FormField
                  label="Berlaku mulai bulan"
                  hint="Perubahan tarif tidak mengubah tagihan yang sudah terbit."
                  required
                >
                  <Input
                    type="month"
                    value={effectiveMonth}
                    onChange={(e) => setEffectiveMonth(e.target.value)}
                    required
                  />
                </FormField>

                <ul className="space-y-3">
                  {active.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-end gap-2">
                      <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                        <Input
                          aria-label={t('billing.components.nameOf', { name: c.name })}
                          value={renamed[c.id] ?? c.name}
                          onChange={(e) => setRenamed((prev) => ({ ...prev, [c.id]: e.target.value }))}
                        />
                      </div>
                      <div className="w-44">
                        <MoneyInput
                          aria-label={t('billing.components.nominalOf', { name: c.name })}
                          value={amountOf(c.id)}
                          onValueChange={(v) => setEdited((prev) => ({ ...prev, [c.id]: v }))}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={t('billing.components.deactivateOf', { name: c.name })}
                        disabled={active.length <= 1}
                        onClick={() => setToDeactivate({ id: c.id, name: c.name })}
                      >
                        {t('billing.components.deactivate')}
                      </Button>
                    </li>
                  ))}
                  {drafts.map((d, index) => (
                    <li key={d.key} className="flex flex-wrap items-end gap-2">
                      <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                        <Input
                          aria-label={t('billing.components.newName', { n: index + 1 })}
                          value={d.name}
                          onChange={(e) => updateDraft(d.key, { name: e.target.value })}
                        />
                      </div>
                      <div className="w-44">
                        <MoneyInput
                          aria-label={t('billing.components.newAmount', { n: index + 1 })}
                          value={d.amount}
                          onValueChange={(v) => updateDraft(d.key, { amount: v })}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={t('billing.components.removeNew', { n: index + 1 })}
                        onClick={() => setDrafts((prev) => prev.filter((x) => x.key !== d.key))}
                      >
                        Hapus
                      </Button>
                    </li>
                  ))}
                </ul>

                <Button type="button" variant="outline" size="sm" onClick={addDraft}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{t('billing.components.add')}</span>
                </Button>

                <p className="text-base font-semibold text-text" data-testid="rate-total">
                  {t('billing.components.total')}: <Money amount={total} />
                </p>
                {!rowsValid ? (
                  <p className="text-sm text-danger-solid" aria-live="polite">
                    {t('billing.components.invalid')}
                  </p>
                ) : null}

                <FormField label="Catatan perubahan (opsional)">
                  <Input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Contoh: Penyesuaian gaji security hasil rapat RW"
                  />
                </FormField>

                <Button type="submit" loading={saving} disabled={!rowsValid}>
                  {t('billing.components.save')}
                </Button>
              </form>
            )}

            {inactive.length > 0 ? (
              <div className="mt-6 space-y-2 border-t border-divider pt-4">
                <h3 className="text-sm font-semibold text-text">
                  {t('billing.components.inactiveTitle')}
                </h3>
                <p className="text-sm text-text-muted">{t('billing.components.inactiveHint')}</p>
                <ul className="space-y-2">
                  {inactive.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-text-muted">{c.name}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={t('billing.components.activateOf', { name: c.name })}
                        onClick={() => void handleToggle(c.id, true)}
                      >
                        {t('billing.components.activate')}
                      </Button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Terbitkan Tagihan Bulanan</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <IssueScheduleCard />
            <InstallmentSettingsCard />
            <p className="text-sm text-text-muted">
              Bila menyala, penerbitan otomatis berjalan pukul 00.05 WIB. Tombol di bawah menerbitkan sekarang bila
              perlu (aman dijalankan berulang / idempoten) dan otomatis memotong saldo deposit rumah.
            </p>
            <FormField label="Periode tagihan (bulan)">
              <Input
                type="month"
                value={genMonth}
                onChange={(e) => setGenMonth(e.target.value)}
              />
            </FormField>
            <Button type="button" onClick={handleGenerateBills} loading={generating}>
              <CalendarPlus className="h-4 w-4" aria-hidden="true" />
              <span>Terbitkan Tagihan Bulan Ini</span>
            </Button>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={toDeactivate !== null}
        onOpenChange={(open) => {
          if (!open) setToDeactivate(null);
        }}
        title={t('billing.components.deactivateTitle', { name: toDeactivate?.name ?? '' })}
        description={t('billing.components.deactivateDescription')}
        confirmLabel={t('billing.components.deactivate')}
        variant="destructive"
        loading={deactivating}
        onConfirm={() => {
          if (!toDeactivate) return;
          setDeactivating(true);
          void handleToggle(toDeactivate.id, false).finally(() => {
            setDeactivating(false);
            setToDeactivate(null);
          });
        }}
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('billing.components.historyTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {ratesQuery.isLoading ? (
            <Skeleton className="h-28 w-full" />
          ) : history.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-6 w-6" aria-hidden="true" />}
              title="Belum ada tarif IPL"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="sp-table">
                <thead>
                  <tr>
                    <th className="font-medium">Berlaku Mulai</th>
                    <th className="font-medium">{t('billing.components.historyBreakdown')}</th>
                    <th className="font-medium">{t('billing.components.historyTotal')}</th>
                    <th className="font-medium">Catatan</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map(({ from, group, fullTotal }) => (
                    <tr key={from} className="border-b border-divider last:border-b-0">
                      <td>{formatDate(from)}</td>
                      <td>
                        <ul className="space-y-0.5">
                          {group.map((r) => (
                            <li key={r.id}>
                              {names.get(r.component_id) ?? 'Komponen'}{' '}
                              <Money amount={r.amount} />
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="num font-semibold">
                        <Money amount={fullTotal} />
                      </td>
                      <td className="text-text-muted">
                        {group.find((r) => r.note)?.note || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
