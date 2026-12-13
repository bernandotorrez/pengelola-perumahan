import { cloneElement, type ReactElement } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import '@/app/i18n';
import type { ComplianceDashboardData, ResidentCashSummary } from '@/features/finance/api';
import type { PopulationStatsPayload } from '@/features/residents/PopulationStatsPage';
import type { AdminSummary, ChartId } from './adminDashboardModel';
import AdminDashboardCharts, { type ChartQuery } from './AdminDashboardCharts';

// jsdom has no layout, so give ResponsiveContainer a real size and let recharts draw the SVG.
vi.mock('recharts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('recharts')>();
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: ReactElement<{ width?: number; height?: number }> }) =>
      cloneElement(children, { width: 640, height: 300 }),
  };
});

const ok = <T,>(data: T): ChartQuery<T> => ({ data, isPending: false, isError: false, refetch: vi.fn() });
const failed = <T,>(): ChartQuery<T> => ({ data: undefined, isPending: false, isError: true, refetch: vi.fn() });
const pending = <T,>(): ChartQuery<T> => ({ data: undefined, isPending: true, isError: false, refetch: vi.fn() });

const compliance: ComplianceDashboardData = {
  period: '2026-12-01',
  kpi: {
    billable_units: 100,
    paid_units: 88,
    pending_units: 4,
    unpaid_units: 8,
    billed_amount: 15_000_000,
    collected_amount: 13_200_000,
    compliance_percent: 88,
    pending_payments: 4,
    arrears_amount: 2_400_000,
    three_month_arrears: 6,
  },
  trend_12m: [
    { period: '2026-11-01', billable_units: 100, paid_units: 80, collected_amount: 12_000_000, compliance_percent: 80 },
    { period: '2026-12-01', billable_units: 100, paid_units: 88, collected_amount: 13_200_000, compliance_percent: 88 },
  ],
  heatmap: [],
  per_rt: [],
  per_block: [
    {
      block_id: 'b-a',
      block_code: 'A',
      rt_number: 1,
      billable_units: 20,
      paid_units: 14,
      pending_units: 2,
      unpaid_units: 4,
      billed_amount: 0,
      collected_amount: 0,
      compliance_percent: 70,
    },
  ],
};
const cash: ResidentCashSummary = {
  balances: [{ cash_account_id: 'c1', name: 'Kas', type: 'cash', balance: 21_500_000 }],
  monthly_trend: [{ period: '2026-12-01', total_in: 13_200_000, total_out: 6_500_000 }],
  by_category: [],
  expenses: [],
};
const population: PopulationStatsPayload = {
  total_units: 100,
  total_active_residents: 320,
  units_by_occupancy: {},
  households_by_status: {},
  by_gender: {},
  by_residency_status: {},
  by_age_group: { '0-5': 20, '6-17': 50, '18-59': 200, '60+': 50 },
  by_rt: [
    { rt_number: 1, rt_name: 'RT 01', units_count: 50, active_residents_count: 160 },
    { rt_number: 2, rt_name: 'RT 02', units_count: 50, active_residents_count: 160 },
  ],
};
const summary: AdminSummary = {
  reports: { new: 4, in_progress: 2, resolved: 9, rejected: 1 },
  tickets: { open: 3, scheduled: 1, in_progress: 2, done: 10, cancelled: 0 },
  panic: null,
  visitors: null,
  guards: null,
};

const ALL: ChartId[] = [
  'complianceTrend',
  'cashFlow',
  'billStatus',
  'topArrears',
  'populationRt',
  'populationAge',
  'reportStatus',
  'ticketStatus',
];

function renderCharts(charts: ChartId[], overrides: Partial<Parameters<typeof AdminDashboardCharts>[0]> = {}) {
  return render(
    <AdminDashboardCharts
      charts={charts}
      compliance={ok(compliance)}
      cash={ok(cash)}
      population={ok(population)}
      summary={ok(summary)}
      {...overrides}
    />,
  );
}

describe('AdminDashboardCharts', () => {
  it('renders every chart as a figure with a text summary, a table toggle and a drawn SVG', async () => {
    const { container } = renderCharts(ALL);
    const figures = screen.getAllByRole('figure');
    expect(figures).toHaveLength(ALL.length);
    for (const figure of figures) {
      expect(within(figure).getByRole('button', { name: 'Lihat sebagai tabel' })).toBeInTheDocument();
      expect(figure).toHaveAccessibleDescription(/\S/);
      expect(figure.querySelector('svg.recharts-surface')).not.toBeNull();
    }
    // Nothing inside the aria-hidden drawing may be reachable by Tab: the table is the keyboard route.
    expect(container.querySelectorAll('[aria-hidden="true"] [tabindex="0"]')).toHaveLength(0);
  });

  it('writes values directly on the bills and population charts, not only in tooltips', () => {
    renderCharts(['billStatus', 'populationAge', 'populationRt', 'topArrears']);
    const bills = screen.getByRole('figure', { name: 'Status tagihan IPL bulan ini' });
    expect(within(bills).getByText('88')).toBeInTheDocument();
    expect(within(bills).getByText('Lunas')).toBeInTheDocument();
    expect(within(bills).getByText('Menunggu verifikasi')).toBeInTheDocument();
    const age = screen.getByRole('figure', { name: 'Penduduk menurut kelompok usia' });
    expect(within(age).getByText('200')).toBeInTheDocument();
    expect(within(age).getByText('18-59 tahun: 200')).toBeInTheDocument();
    const arrears = screen.getByRole('figure', { name: 'Tunggakan terbanyak per blok' });
    expect(within(arrears).getAllByText('6').length).toBeGreaterThan(0);
  });

  it('labels the axes of the trend chart and marks the latest rate', () => {
    renderCharts(['complianceTrend']);
    const trend = screen.getByRole('figure', { name: 'Tren kepatuhan IPL 12 bulan' });
    // Axis title and legend entry.
    expect(within(trend).getAllByText('Kepatuhan (%)')).toHaveLength(2);
    expect(within(trend).getByText('88%')).toBeInTheDocument();
    expect(within(trend).getByText('Nov 26')).toBeInTheDocument();
  });

  it('gives each chart the same data as a real table', async () => {
    const user = userEvent.setup();
    renderCharts(['topArrears', 'reportStatus']);
    const arrears = screen.getByRole('figure', { name: 'Tunggakan terbanyak per blok' });
    await user.click(within(arrears).getByRole('button', { name: 'Lihat sebagai tabel' }));
    const region = within(arrears).getByRole('region', { name: 'Tabel tunggakan per blok' });
    expect(within(region).getByRole('cell', { name: 'Blok A · RT 01' })).toBeInTheDocument();
    expect(within(region).getByRole('columnheader', { name: 'Rumah belum lunas' })).toBeInTheDocument();

    const reports = screen.getByRole('figure', { name: 'Laporan warga menurut status' });
    await user.click(within(reports).getByRole('button', { name: 'Lihat sebagai tabel' }));
    const table = within(reports).getByRole('region', { name: 'Tabel laporan warga menurut status' });
    expect(within(table).getAllByRole('row')).toHaveLength(5);
  });

  it('shows an empty state instead of a blank chart', () => {
    renderCharts(['topArrears', 'complianceTrend'], {
      compliance: ok({
        ...compliance,
        kpi: { ...compliance.kpi },
        trend_12m: compliance.trend_12m.map((row) => ({ ...row, billable_units: 0 })),
        per_block: [],
      }),
    });
    expect(screen.getAllByText('Semua rumah sudah lunas bulan ini.').length).toBeGreaterThan(0);
    expect(screen.getByText('Belum ada data.')).toBeInTheDocument();
  });

  it('skips a chart whose section the role may not read and the single-RT comparison', () => {
    renderCharts(['reportStatus', 'ticketStatus', 'populationRt'], {
      summary: ok({ ...summary, reports: null }),
      population: ok({ ...population, by_rt: population.by_rt.slice(0, 1) }),
    });
    expect(screen.queryByRole('figure', { name: 'Laporan warga menurut status' })).not.toBeInTheDocument();
    expect(screen.queryByRole('figure', { name: 'Penduduk per RT' })).not.toBeInTheDocument();
    expect(screen.getByRole('figure', { name: 'Tiket perawatan menurut status' })).toBeInTheDocument();
  });

  it('shows a skeleton while loading and a retry button when a source fails', async () => {
    const user = userEvent.setup();
    const retry = vi.fn();
    renderCharts(['cashFlow', 'populationAge'], {
      cash: pending(),
      population: { ...failed<PopulationStatsPayload>(), refetch: retry },
    });
    expect(screen.getByRole('heading', { name: 'Kas masuk dan keluar 6 bulan' })).toBeInTheDocument();
    expect(screen.getByText('Memuat…')).toBeInTheDocument();
    expect(screen.getByText('Grafik tidak dapat dimuat.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
