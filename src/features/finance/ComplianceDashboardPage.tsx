import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, CheckCircle2, Table2, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CartesianGrid,
  Line,
  LineChart,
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
import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import {
  getArrearsList,
  getComplianceDashboard,
  sendPaymentReminders,
} from './api';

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

  const [month, setMonth] = useState(currentMonth());
  const [rtFilter, setRtFilter] = useState('all');
  const [minMonths, setMinMonths] = useState('1');
  const [showTrendTable, setShowTrendTable] = useState(false);
  const [selectedUnitIds, setSelectedUnitIds] = useState<string[]>([]);
  const [sending, setSending] = useState(false);

  const periodIso = `${month}-01`;

  const rtsQuery = useQuery({
    queryKey: ['structure', 'rts'],
    queryFn: async () => {
      const { data, error } = await supabase.from('rts').select('id, number, name').order('number');
      if (error) throw error;
      return data ?? [];
    },
  });

  const dashboardQuery = useQuery({
    queryKey: ['finance', 'compliance', periodIso, rtFilter],
    queryFn: () => getComplianceDashboard(periodIso, rtFilter),
  });

  const arrearsQuery = useQuery({
    queryKey: ['finance', 'arrears', minMonths, rtFilter],
    queryFn: () => getArrearsList(Number(minMonths), rtFilter),
  });

  const dash = dashboardQuery.data;
  const arrears = arrearsQuery.data ?? [];

  const heatmapMatrix = useMemo(() => {
    const items = dash?.heatmap ?? [];
    const months = Array.from(new Set(items.map((i) => i.period))).sort();
    const blockCodes = Array.from(new Set(items.map((i) => i.block_code)));
    const lookup = new Map(items.map((i) => [`${i.block_code}:${i.period}`, i]));
    return { months, blockCodes, lookup };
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
        subtitle="Pantau persentase kepatuhan bulanan per blok dan kelola penagihan tunggakan."
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <FormField label="Periode">
          <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </FormField>
        <FormField label="Filter RT">
          <Select value={rtFilter} onValueChange={setRtFilter}>
            <SelectTrigger>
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
        <FormField label="Tunggakan minimal">
          <Select value={minMonths} onValueChange={setMinMonths}>
            <SelectTrigger>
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
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-sm font-medium text-text-muted">
                  Menunggu Verifikasi
                </CardTitle>
              </CardHeader>
              <CardContent>
                <p className="num text-2xl font-bold text-warning-text">
                  {dash.kpi.pending_units} rumah
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-sm font-medium text-text-muted">Belum Bayar</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="num text-2xl font-bold text-danger-text">
                  {dash.kpi.unpaid_units} rumah
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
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
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-divider text-text-muted">
                        <th className="py-2 pr-3">Bulan</th>
                        <th className="py-2 pr-3">Lunas / Total</th>
                        <th className="py-2">Kepatuhan (%)</th>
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
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="h-56 w-full" aria-label="Grafik tren kepatuhan 12 bulan">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={dash.trend_12m.map((r) => ({
                        bulan: r.period.slice(2, 7),
                        Kepatuhan: r.compliance_percent,
                      }))}
                    >
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="bulan" />
                      <YAxis domain={[0, 100]} tickFormatter={(v: number) => `${v}%`} />
                      <Tooltip formatter={(val) => `${val}%`} />
                      <Line type="monotone" dataKey="Kepatuhan" stroke="#0B7A64" strokeWidth={2} />
                    </LineChart>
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
            <CardContent className="overflow-x-auto">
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
                  {heatmapMatrix.blockCodes.map((code) => (
                    <tr key={code} className="border-b border-divider last:border-b-0">
                      <td className="py-2 pr-3 text-left font-semibold">Blok {code}</td>
                      {heatmapMatrix.months.map((m) => {
                        const cell = heatmapMatrix.lookup.get(`${code}:${m}`);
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
        </>
      )}

      <Card>
        <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3">
          <CardTitle className="text-base">Daftar Tunggakan ({arrears.length} rumah)</CardTitle>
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
        </CardHeader>
        <CardContent>
          {arrearsQuery.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : arrears.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 className="h-6 w-6" aria-hidden="true" />}
              title="Tidak ada tunggakan pada filter ini"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-divider text-text-muted">
                    <th className="py-2 pr-2 font-medium">Pilih</th>
                    <th className="py-2 pr-3 font-medium">Rumah</th>
                    <th className="py-2 pr-3 font-medium">RT</th>
                    <th className="py-2 pr-3 font-medium">Penanggung</th>
                    <th className="py-2 pr-3 font-medium">Bulan</th>
                    <th className="py-2 font-medium">Total Tunggakan</th>
                  </tr>
                </thead>
                <tbody>
                  {arrears.map((row) => {
                    const checked = selectedUnitIds.includes(row.unit_id);
                    const boxId = `arrear-select-${row.unit_id}`;
                    return (
                      <tr key={row.unit_id} className="border-b border-divider last:border-b-0">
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
                        <td className="py-2 pr-3 font-semibold">{row.unit_label}</td>
                        <td className="py-2 pr-3">RT {String(row.rt_number).padStart(2, '0')}</td>
                        <td className="py-2 pr-3">{row.responsible_name}</td>
                        <td className="num py-2 pr-3">{row.months_unpaid} bln</td>
                        <td className="num py-2 font-bold text-danger-text">
                          <Money amount={row.total_arrears} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
