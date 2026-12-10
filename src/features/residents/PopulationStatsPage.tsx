import { useQuery } from '@tanstack/react-query';
import { BarChart3, Table2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { supabase } from '@/lib/supabase';

export interface PopulationStatsPayload {
  total_units: number;
  total_active_residents: number;
  units_by_occupancy: Record<string, number>;
  households_by_status: Record<string, number>;
  by_gender: Record<string, number>;
  by_residency_status: Record<string, number>;
  by_age_group: Record<string, number>;
  by_rt: Array<{
    rt_number: number;
    rt_name: string;
    units_count: number;
    active_residents_count: number;
  }>;
}

const CHART_COLORS = [
  'var(--wk-chart-1)',
  'var(--wk-chart-2)',
  'var(--wk-chart-3)',
  'var(--wk-chart-4)',
  'var(--wk-chart-5)',
  'var(--wk-chart-6)',
];

export async function fetchPopulationStats(rtId?: string): Promise<PopulationStatsPayload> {
  const { data, error } = await supabase.rpc('get_population_stats', {
    p_rt_id: rtId && rtId !== 'all' ? rtId : undefined,
  });
  if (error) throw error;
  return data as unknown as PopulationStatsPayload;
}

export function PopulationStatsPage() {
  const { t } = useTranslation();
  const [rtId, setRtId] = useState('all');
  const [viewMode, setViewMode] = useState<'chart' | 'table'>('chart');

  const rtsQuery = useQuery({
    queryKey: ['structure', 'rts'],
    queryFn: async () => {
      const { data, error } = await supabase.from('rts').select('id, number, name').order('number');
      if (error) throw error;
      return data ?? [];
    },
  });

  const statsQuery = useQuery({
    queryKey: ['stats', 'population', rtId],
    queryFn: () => fetchPopulationStats(rtId),
  });

  const stats = statsQuery.data;

  const occupancyRows = stats
    ? Object.entries(stats.units_by_occupancy).map(([key, count]) => ({
        key,
        label: t(`enums.occupancy_status.${key}`, key),
        count,
      }))
    : [];

  const ageRows = stats
    ? ['0-5', '6-17', '18-59', '60+', 'unknown'].map((key) => ({
        key,
        label: key === 'unknown' ? 'Belum diisi' : `${key} tahun`,
        count: stats.by_age_group[key] ?? 0,
      }))
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Statistik Kependudukan"
        subtitle="Ringkasan agregat rumah, keluarga, dan sebaran usia tanpa data identitas pribadi."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setViewMode((m) => (m === 'chart' ? 'table' : 'chart'))}
          >
            {viewMode === 'chart' ? (
              <>
                <Table2 className="h-4 w-4" aria-hidden="true" />
                <span>{t('common.view_as_table')}</span>
              </>
            ) : (
              <>
                <BarChart3 className="h-4 w-4" aria-hidden="true" />
                <span>{t('common.view_as_chart')}</span>
              </>
            )}
          </Button>
        }
      />

      <div className="max-w-xs">
        <Select value={rtId} onValueChange={setRtId}>
          <SelectTrigger aria-label="Filter RT statistik">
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
      </div>

      {statsQuery.isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : !stats ? (
        <EmptyState title="Statistik belum tersedia" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-sm text-text-muted">Total Rumah</CardTitle>
              </CardHeader>
              <CardContent className="num text-2xl font-bold text-text">
                {stats.total_units}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-sm text-text-muted">KK Terverifikasi</CardTitle>
              </CardHeader>
              <CardContent className="num text-2xl font-bold text-text">
                {stats.households_by_status.verified ?? 0}
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-1">
                <CardTitle className="text-sm text-text-muted">Jiwa Aktif</CardTitle>
              </CardHeader>
              <CardContent className="num text-2xl font-bold text-text">
                {stats.total_active_residents}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Status Hunian Rumah</CardTitle>
              </CardHeader>
              <CardContent>
                {viewMode === 'table' ? (
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-divider text-text-muted">
                      <tr>
                        <th className="py-2 font-semibold">Status</th>
                        <th className="py-2 text-right font-semibold">Jumlah</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-divider">
                      {occupancyRows.map((row) => (
                        <tr key={row.key}>
                          <td className="py-2">{row.label}</td>
                          <td className="num py-2 text-right font-semibold">{row.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={occupancyRows}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--wk-divider)" />
                        <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'var(--wk-text-muted)' }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: 'var(--wk-text-muted)' }} />
                        <Tooltip />
                        <Bar dataKey="count" name="Jumlah rumah">
                          {occupancyRows.map((entry, idx) => (
                            <Cell
                              key={entry.key}
                              fill={CHART_COLORS[idx % CHART_COLORS.length]}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Kelompok Usia Warga</CardTitle>
              </CardHeader>
              <CardContent>
                {viewMode === 'table' ? (
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-divider text-text-muted">
                      <tr>
                        <th className="py-2 font-semibold">Kelompok Usia</th>
                        <th className="py-2 text-right font-semibold">Jumlah</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-divider">
                      {ageRows.map((row) => (
                        <tr key={row.key}>
                          <td className="py-2">{row.label}</td>
                          <td className="num py-2 text-right font-semibold">{row.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={ageRows}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--wk-divider)" />
                        <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'var(--wk-text-muted)' }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: 'var(--wk-text-muted)' }} />
                        <Tooltip />
                        <Bar dataKey="count" name="Jumlah warga" fill="var(--wk-chart-1)" />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
