import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, CheckCircle2, Table2, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatPeriod, formatRupiah } from '@/lib/format';
import { hasAnyRole } from '@/lib/permissions';
import { supabase } from '@/lib/supabase';
import {
  arrearsPageSize,
  getArrearsList,
  getComplianceDashboard,
  sendPaymentReminders,
  type ArrearsFilters,
} from './api';
import { ComplianceBreakdown } from './ComplianceBreakdown';

function currentMonth(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${y}-${m}`;
}

function heatmapCellPresentation(pct: number | null) {
  if (pct === null) {
    return {
      symbol: '—',
      label: 'N/A',
      cls: 'bg-surface-subtle text-text-muted border-divider',
    };
  }
  if (pct >= 90) {
    return {
      symbol: '✓',
      label: `${pct}%`,
      cls: 'bg-success-soft text-success-text border-divider font-semibold',
    };
  }
  if (pct >= 60) {
    return {
      symbol: '◐',
      label: `${pct}%`,
      cls: 'bg-warning-soft text-warning-text border-divider font-semibold',
    };
  }
  return {
    symbol: '!',
    label: `${pct}%`,
    cls: 'bg-danger-soft text-danger-text border-divider font-semibold',
  };
}

export function ComplianceDashboardPage() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const userId = session?.user.id ?? '';
  const canSeeEstate = hasAnyRole(claims, ['bendahara', 'ketua_rw', 'super_admin']);
  const canRemind = hasAnyRole(claims, ['bendahara', 'ketua_rt', 'super_admin']);

  const [month, setMonth] = useState(currentMonth());
  const [rtFilter, setRtFilter] = useState('all');
  const [blockFilter, setBlockFilter] = useState('all');
  const [arrearsStatus, setArrearsStatus] = useState<ArrearsFilters['status']>('all');
  const [minMonths, setMinMonths] = useState('1');
  const [cursors, setCursors] = useState<string[]>([]);
  const [exporting, setExporting] = useState<'excel' | 'pdf' | null>(null);
  const [showTrendTable, setShowTrendTable] = useState(false);
  const [selectedUnitIds, setSelectedUnitIds] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  const periodIso = `${month}-01`;
  const filters = {
    minMonths: Number(minMonths),
    rtId: rtFilter,
    blockId: blockFilter,
    status: arrearsStatus,
    period: periodIso,
  };
  const cursor = cursors.at(-1);
  function resetArrears() {
    setCursors([]);
    setSelectedUnitIds([]);
  }

  const scopes = claims?.rt_scopes ?? [];
  const rtsQuery = useQuery({
    queryKey: ['finance', 'compliance-rts', estateId, canSeeEstate, scopes],
    enabled: Boolean(estateId),
    queryFn: async () => {
      const query = supabase
        .from('rts')
        .select('id, number, name')
        .eq('estate_id', estateId)
        .order('number');
      const { data, error } = await (canSeeEstate ? query : query.in('id', scopes));
      if (error) throw error;
      return data;
    },
  });
  const blocksQuery = useQuery({
    queryKey: ['finance', 'compliance-blocks', estateId, rtFilter, canSeeEstate, scopes],
    enabled: Boolean(estateId),
    queryFn: async () => {
      const query = supabase
        .from('blocks')
        .select('id, code, rts(number)')
        .eq('estate_id', estateId)
        .order('code');
      if (rtFilter !== 'all') query.eq('rt_id', rtFilter);
      else if (!canSeeEstate) query.in('rt_id', scopes);
      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
  });
  const dashboardQuery = useQuery({
    queryKey: ['finance', 'compliance', estateId, userId, periodIso, rtFilter, blockFilter],
    enabled: Boolean(estateId),
    queryFn: () => getComplianceDashboard(periodIso, rtFilter, blockFilter),
  });
  const arrearsQuery = useQuery({
    queryKey: ['finance', 'arrears', estateId, userId, filters, cursor],
    enabled: Boolean(estateId),
    queryFn: () => getArrearsList(filters, cursor),
  });

  const dash = dashboardQuery.data;
  const currentPage = arrearsQuery.data ?? [];
  const arrears = currentPage.slice(0, arrearsPageSize);

  async function handleExport(kind: 'excel' | 'pdf') {
    if (!dash) return;
    setExporting(kind);
    try {
      const { exportCompliance } = await import('./exportCompliance');
      await exportCompliance(kind, dash, filters);
    } catch {
      toast.error(t('compliance.exportError'));
    } finally {
      setExporting(null);
    }
  }

  const heatmapMatrix = useMemo(() => {
    const items = dash?.heatmap ?? [];
    const months = Array.from(new Set(items.map((i) => i.period))).sort();
    const blocks = Array.from(new Map(items.map((i) => [i.block_id, i.block_code])).entries());
    const lookup = new Map(items.map((i) => [`${i.block_id}:${i.period}`, i]));
    return { months, blocks, lookup };
  }, [dash?.heatmap]);

  async function handleSendReminders() {
    if (selectedUnitIds.length === 0) return;
    setSending(true);
    try {
      const sent = await sendPaymentReminders(selectedUnitIds);
      toast.success(
        sent > 0
          ? `Pengingat tagihan dikirim ke ${sent} rumah.`
          : 'Pengingat sudah dikirim dalam 3 hari terakhir untuk rumah terpilih.',
      );
      setSelectedUnitIds([]);
      await queryClient.invalidateQueries({ queryKey: ['finance', 'arrears'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kepatuhan Pembayaran IPL"
        subtitle={t('compliance.subtitle')}
        actions={
          dash &&
          (['excel', 'pdf'] as const).map((kind) => (
            <Button
              key={kind}
              type="button"
              variant="outline"
              onClick={() => void handleExport(kind)}
              loading={exporting === kind}
              disabled={Boolean(exporting)}
            >
              {t(`compliance.export.${kind}`)}
            </Button>
          ))
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <FormField label="Periode">
          <Input
            type="month"
            value={month}
            onChange={(event) => {
              if (event.target.value) {
                setMonth(event.target.value);
                resetArrears();
              }
            }}
          />
        </FormField>
        <FormField label="Filter RT">
          <Select
            value={rtFilter}
            onValueChange={(value) => {
              setRtFilter(value);
              setBlockFilter('all');
              resetArrears();
            }}
          >
            <SelectTrigger aria-label={t('compliance.filterRt')}>
              <SelectValue placeholder="Semua RT" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua RT</SelectItem>
              {(rtsQuery.data ?? []).map((rt) => (
                <SelectItem key={rt.id} value={rt.id}>
                  {rt.name ?? `RT ${String(rt.number).padStart(2, '0')}`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField label={t('compliance.block')}>
          <Select
            value={blockFilter}
            onValueChange={(value) => {
              setBlockFilter(value);
              resetArrears();
            }}
          >
            <SelectTrigger aria-label={t('compliance.block')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('compliance.allBlocks')}</SelectItem>
              {(blocksQuery.data ?? []).map((block) => (
                <SelectItem key={block.id} value={block.id}>
                  {t('compliance.blockName', { block: block.code, rt: block.rts?.number })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FormField>
        <FormField label={t('compliance.arrearsStatus')}>
          <Select
            value={arrearsStatus}
            onValueChange={(value) => {
              if (value === 'all' || value === 'unpaid' || value === 'pending_verification') {
                setArrearsStatus(value);
                resetArrears();
              }
            }}
          >
            <SelectTrigger aria-label={t('compliance.arrearsStatus')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('compliance.allArrearsStatuses')}</SelectItem>
              <SelectItem value="unpaid">{t('status.bill.unpaid')}</SelectItem>
              <SelectItem value="pending_verification">
                {t('status.bill.pending_verification')}
              </SelectItem>
            </SelectContent>
          </Select>
        </FormField>
        <FormField label={t('compliance.minArrears')}>
          <Select
            value={minMonths}
            onValueChange={(value) => {
              setMinMonths(value);
              resetArrears();
            }}
          >
            <SelectTrigger aria-label={t('compliance.minArrears')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1">1+ bulan</SelectItem>
              <SelectItem value="2">2+ bulan</SelectItem>
              <SelectItem value="3">3+ bulan</SelectItem>
            </SelectContent>
          </Select>
        </FormField>
      </div>

      {dashboardQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : dashboardQuery.isError ? (
        <Button variant="outline" onClick={() => void dashboardQuery.refetch()}>
          {t('compliance.retryDashboard')}
        </Button>
      ) : !dash ? (
        <EmptyState title="Belum ada data kepatuhan pada periode ini" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-sm font-medium text-text-muted">Kepatuhan</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="num text-2xl font-bold text-text">{dash.kpi.compliance_percent}%</p>
                <p className="text-xs text-text-muted">
                  {dash.kpi.paid_units} dari {dash.kpi.billable_units} rumah lunas
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-sm font-medium text-text-muted">Terkumpul</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="num text-2xl font-bold text-success-text">
                  <Money amount={dash.kpi.collected_amount} />
                </p>
                <p className="text-xs text-text-muted">
                  {t('compliance.billedTarget', { amount: formatRupiah(dash.kpi.billed_amount) })}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-sm font-medium text-text-muted">
                  {t('compliance.queue')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="num text-2xl font-bold text-warning-text">
                  {dash.kpi.pending_payments}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-sm font-medium text-text-muted">
                  {t('compliance.totalArrears')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="num text-2xl font-bold text-danger-text">
                  <Money amount={dash.kpi.arrears_amount} />
                </p>
                <p className="text-xs text-text-muted">
                  {t('compliance.longArrears', { count: dash.kpi.three_month_arrears })}
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-action" aria-hidden="true" />
                <CardTitle className="text-base">Tren Kepatuhan 12 Bulan (%)</CardTitle>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setShowTrendTable((v) => !v)}
              >
                <Table2 className="h-4 w-4" aria-hidden="true" />
                <span>{showTrendTable ? 'Lihat sebagai grafik' : 'Lihat sebagai tabel'}</span>
              </Button>
            </CardHeader>
            <CardContent>
              {showTrendTable ? (
                <div
                  className="focus-ring overflow-x-auto"
                  // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- The table scrolls horizontally.
                  tabIndex={0}
                  role="region"
                  aria-label={t('compliance.trendTable')}
                >
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-divider text-text-muted">
                        <th className="py-2 pr-3">Bulan</th>
                        <th className="py-2 pr-3">Lunas / Total</th>
                        <th scope="col" className="py-2">
                          {t('compliance.rate')} (%)
                        </th>
                        <th scope="col" className="py-2">
                          {t('compliance.collected')}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {dash.trend_12m.map((row) => (
                        <tr key={row.period} className="border-b border-divider last:border-b-0">
                          <td className="py-2 pr-3">{row.period.slice(0, 7)}</td>
                          <td className="num py-2 pr-3">
                            {row.paid_units} / {row.billable_units}
                          </td>
                          <td className="num py-2 font-semibold">{row.compliance_percent}%</td>
                          <td className="num py-2">
                            <Money amount={row.collected_amount} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="h-56 w-full" role="group" aria-label={t('compliance.trendChart')}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={dash.trend_12m.map((row) => ({
                        month: row.period.slice(2, 7),
                        compliance: row.compliance_percent,
                        collected: row.collected_amount,
                      }))}
                    >
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="month" />
                      <YAxis
                        yAxisId="rate"
                        domain={[0, 100]}
                        tickFormatter={(v: number) => `${v}%`}
                      />
                      <YAxis yAxisId="money" orientation="right" hide />
                      <Tooltip
                        formatter={(value, name) => {
                          const amount = Number(value);
                          return name === t('compliance.collected')
                            ? formatRupiah(amount)
                            : `${amount}%`;
                        }}
                      />
                      <Legend />
                      <Bar
                        yAxisId="money"
                        dataKey="collected"
                        name={t('compliance.collected')}
                        fill="var(--wk-action)"
                        isAnimationActive={false}
                      />
                      <Line
                        yAxisId="rate"
                        type="monotone"
                        dataKey="compliance"
                        name={t('compliance.rate')}
                        stroke="var(--wk-accent-action)"
                        strokeWidth={2}
                        isAnimationActive={false}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Peta Kepatuhan Blok × Bulan (✓ ≥90% · ◐ ≥60% · ! &lt;60%)
              </CardTitle>
            </CardHeader>
            <CardContent
              className="focus-ring overflow-x-auto"
              tabIndex={0}
              role="region"
              aria-label={t('compliance.heatmap')}
            >
              <table className="w-full border-collapse text-center text-xs">
                <thead>
                  <tr className="border-b border-divider text-text-muted">
                    <th className="py-2 pr-3 text-left font-medium">Blok</th>
                    {heatmapMatrix.months.map((m) => (
                      <th key={m} className="px-2 py-2 font-medium">
                        {m.slice(0, 7)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {heatmapMatrix.blocks.map(([id, code]) => (
                    <tr key={id} className="border-b border-divider last:border-b-0">
                      <th scope="row" className="py-2 pr-3 text-left font-semibold">
                        Blok {code}
                      </th>
                      {heatmapMatrix.months.map((m) => {
                        const cell = heatmapMatrix.lookup.get(`${id}:${m}`);
                        const pres = heatmapCellPresentation(cell?.compliance_percent ?? null);
                        return (
                          <td key={m} className="p-1.5">
                            <span
                              className={`num inline-flex min-w-[64px] items-center justify-center gap-1 rounded-[6px] border px-2 py-1 ${pres.cls}`}
                            >
                              <span aria-hidden="true">{pres.symbol}</span>
                              <span>{pres.label}</span>
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
          <ComplianceBreakdown
            title={t('compliance.byRt')}
            rows={dash.per_rt.map((row) => ({
              ...row,
              id: row.rt_id,
              name: t('roles.rt_name', { number: row.rt_number }),
            }))}
          />
          <ComplianceBreakdown
            title={t('compliance.byBlock')}
            rows={dash.per_block.map((row) => ({
              ...row,
              id: row.block_id,
              name: t('compliance.blockName', { block: row.block_code, rt: row.rt_number }),
            }))}
          />
        </>
      )}

      <Card>
        <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3">
          <CardTitle className="text-base">Daftar Tunggakan ({arrears.length} rumah)</CardTitle>
          {canRemind && (
            <Button
              type="button"
              size="sm"
              disabled={selectedUnitIds.length === 0}
              loading={sending}
              onClick={handleSendReminders}
            >
              <BellRing className="h-4 w-4" aria-hidden="true" />
              <span>Kirim Pengingat ({selectedUnitIds.length})</span>
            </Button>
          )}
        </CardHeader>
        <CardContent>
          {arrearsQuery.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : arrearsQuery.isError ? (
            <Button variant="outline" onClick={() => void arrearsQuery.refetch()}>
              {t('compliance.retryArrears')}
            </Button>
          ) : arrears.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-6 w-6" aria-hidden="true" />}
              title="Tidak ada tunggakan pada filter ini"
            />
          ) : (
            <div
              className="focus-ring overflow-x-auto"
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- The table scrolls horizontally.
              tabIndex={0}
              role="region"
              aria-label={t('compliance.arrears')}
            >
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-divider text-text-muted">
                    {canRemind && (
                      <th scope="col" className="py-2 pr-2 font-medium">
                        Pilih
                      </th>
                    )}
                    <th className="py-2 pr-3 font-medium">Rumah</th>
                    <th className="py-2 pr-3 font-medium">RT</th>
                    <th className="py-2 pr-3 font-medium">Penanggung</th>
                    <th className="py-2 pr-3 font-medium">Bulan</th>
                    <th scope="col" className="py-2 font-medium">
                      Total Tunggakan
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      {t('compliance.lastPaid')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {arrears.map((row) => {
                    const checked = selectedUnitIds.includes(row.unit_id);
                    const boxId = `arrear-select-${row.unit_id}`;
                    return (
                      <tr key={row.unit_id} className="border-b border-divider last:border-b-0">
                        {canRemind && (
                          <td className="py-2 pr-2">
                            <Checkbox
                              id={boxId}
                              aria-label={`Pilih ${row.unit_label}`}
                              checked={checked}
                              onCheckedChange={(next) => {
                                setSelectedUnitIds((prev) =>
                                  next
                                    ? [...prev, row.unit_id]
                                    : prev.filter((id) => id !== row.unit_id),
                                );
                              }}
                            />
                          </td>
                        )}
                        <td className="py-2 pr-3 font-semibold">{row.unit_label}</td>
                        <td className="py-2 pr-3">RT {String(row.rt_number).padStart(2, '0')}</td>
                        <td className="py-2 pr-3">{row.responsible_name}</td>
                        <td className="num py-2 pr-3">{row.months_unpaid} bln</td>
                        <td className="num py-2 font-bold text-danger-text">
                          <Money amount={row.total_arrears} />
                        </td>
                        <td className="py-2 pl-3">
                          {row.last_paid_period ? formatPeriod(row.last_paid_period) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {(cursors.length > 0 || currentPage.length > arrearsPageSize) && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                disabled={!cursors.length}
                onClick={() => {
                  setCursors((previous) => previous.slice(0, -1));
                  setSelectedUnitIds([]);
                }}
              >
                {t('compliance.previous')}
              </Button>
              <span>{t('compliance.page', { page: cursors.length + 1 })}</span>
              <Button
                variant="outline"
                disabled={currentPage.length <= arrearsPageSize}
                onClick={() => {
                  const lastLabel = arrears.at(-1)?.unit_label;
                  if (lastLabel) {
                    setCursors((previous) => [...previous, lastLabel]);
                    setSelectedUnitIds([]);
                  }
                }}
              >
                {t('compliance.next')}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
