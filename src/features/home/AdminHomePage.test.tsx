import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '@/app/i18n';
import type { AppClaims, AppRole } from '@/features/auth/types';
import type { ComplianceDashboardData, ResidentCashSummary } from '@/features/finance/api';
import type { PopulationStatsPayload } from '@/features/residents/PopulationStatsPage';
import { makeClaims } from '@/test/factories';
import type { AdminSummary } from './adminDashboardModel';
import { AdminHomePage } from './AdminHomePage';

const mocks = vi.hoisted(() => ({
  claims: null as unknown as AppClaims,
  counts: {} as Record<string, number>,
  getComplianceDashboard: vi.fn(),
  getResidentCashSummary: vi.fn(),
  getDashboardPopulation: vi.fn(),
  getAdminDashboardSummary: vi.fn(),
  getAdminIdentity: vi.fn(),
  getLatestAnnouncements: vi.fn(),
  getUpcomingAgenda: vi.fn(),
}));

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ session: { user: { id: 'user-1' } }, claims: mocks.claims }),
}));
vi.mock('@/features/meetings/MyMeetingActions', () => ({ MyMeetingActions: () => null }));
vi.mock('@/features/finance/api', () => ({
  getComplianceDashboard: mocks.getComplianceDashboard,
  getResidentCashSummary: mocks.getResidentCashSummary,
}));
vi.mock('./adminDashboardApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./adminDashboardApi')>()),
  getDashboardPopulation: mocks.getDashboardPopulation,
  getAdminDashboardSummary: mocks.getAdminDashboardSummary,
  getAdminIdentity: mocks.getAdminIdentity,
  getLatestAnnouncements: mocks.getLatestAnnouncements,
  getUpcomingAgenda: mocks.getUpcomingAgenda,
}));
vi.mock('@/lib/supabase', () => {
  const chain = (table: string) => {
    const query: Record<string, unknown> = {
      select: () => query,
      eq: () => query,
      in: () => query,
      then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
        Promise.resolve({ count: mocks.counts[table] ?? 0, error: null }).then(resolve, reject),
    };
    return query;
  };
  return { supabase: { from: chain } };
});
vi.mock('@tanstack/react-router', async () => {
  const actual =
    await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return {
    ...actual,
    Link: ({ children, to, ...rest }: { children: React.ReactNode; to: string }) => (
      <a href={to} {...rest}>
        {children}
      </a>
    ),
  };
});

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
      paid_units: 15,
      pending_units: 1,
      unpaid_units: 4,
      billed_amount: 3_000_000,
      collected_amount: 2_250_000,
      compliance_percent: 75,
    },
  ],
};

const cash: ResidentCashSummary = {
  balances: [
    { cash_account_id: 'c1', name: 'Kas tunai', type: 'cash', balance: 1_500_000 },
    { cash_account_id: 'c2', name: 'Bank', type: 'bank', balance: 20_000_000 },
  ],
  monthly_trend: [
    { period: '2026-11-01', total_in: 12_000_000, total_out: 8_000_000 },
    { period: '2026-12-01', total_in: 13_200_000, total_out: 6_500_000 },
  ],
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

const emptySummary: AdminSummary = { reports: null, tickets: null, panic: null, visitors: null, guards: null };
const tickets = { open: 3, scheduled: 1, in_progress: 2, done: 10, cancelled: 0 };
const reports = { new: 4, in_progress: 2, resolved: 9, rejected: 1 };

const SUMMARY_BY_ROLE: Partial<Record<AppRole, AdminSummary>> = {
  bendahara: { ...emptySummary, tickets },
  sekretaris: { ...emptySummary, tickets, reports },
  ketua_rt: { ...emptySummary, tickets, reports, panic: { active: 0, acknowledged: 0 } },
  koordinator_security: {
    ...emptySummary,
    reports,
    panic: { active: 2, acknowledged: 1 },
    visitors: { inside: 7, overdue: 1 },
    guards: { onDuty: 3 },
  },
};

function renderFor(role: AppRole, rtScopes: string[] = []) {
  mocks.claims = makeClaims({ roles: [role], rt_scopes: rtScopes, household_id: null, aal: 'aal2' });
  mocks.getAdminDashboardSummary.mockResolvedValue(SUMMARY_BY_ROLE[role] ?? emptySummary);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AdminHomePage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.counts = { households: 3, payments: 5, cash_transactions: 2, announcements: 1 };
  mocks.getComplianceDashboard.mockResolvedValue(compliance);
  mocks.getResidentCashSummary.mockResolvedValue(cash);
  mocks.getDashboardPopulation.mockResolvedValue(population);
  mocks.getAdminIdentity.mockResolvedValue({ name: 'Bu Ratna', estateName: 'Perumahan KIR 2' });
  mocks.getLatestAnnouncements.mockResolvedValue([]);
  mocks.getUpcomingAgenda.mockResolvedValue([]);
});

const heading = (name: string | RegExp, level?: number) => screen.findByRole('heading', { name, level });
/** A finished chart card (a loading placeholder has the same heading but is not a figure). */
const chart = (name: string) => screen.findByRole('figure', { name });

describe('AdminHomePage for the treasurer', () => {
  it('keeps the page title and the queue the e2e relies on', async () => {
    renderFor('bendahara');
    expect(screen.getByRole('heading', { level: 1, name: 'Dasbor Pengurus' })).toBeInTheDocument();
    expect(await heading('Pembayaran menunggu verifikasi')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Verifikasi pembayaran' })).toHaveAttribute(
      'href',
      '/admin/tagihan/verifikasi',
    );
    expect(screen.queryByRole('heading', { name: 'Keluarga menunggu verifikasi' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Lihat dasbor kepatuhan' })).toHaveAttribute('href', '/admin/kepatuhan');
    expect(screen.getByRole('heading', { level: 2, name: 'Perlu tindakan' })).toBeInTheDocument();
  });

  it('greets by name with the date and the estate in the header', async () => {
    renderFor('bendahara');
    expect(await screen.findByText(/Selamat (pagi|siang|sore|malam), Bu Ratna · .+ · Perumahan KIR 2/)).toBeInTheDocument();
  });

  it('shows finance KPIs with a trend hint', async () => {
    renderFor('bendahara');
    expect(await screen.findByText('88%')).toBeInTheDocument();
    expect(screen.getByText('Kepatuhan IPL bulan ini')).toBeInTheDocument();
    expect(screen.getByText(/88 dari 100 rumah lunas · naik 8 poin dari bulan lalu/)).toBeInTheDocument();
    expect(screen.getByText('Total tunggakan')).toBeInTheDocument();
    expect(screen.getByText('Saldo kas')).toBeInTheDocument();
    expect(screen.queryByText('Alarm darurat aktif')).not.toBeInTheDocument();
  });

  it('renders the finance charts and the ticket chart but not the report chart', async () => {
    renderFor('bendahara');
    expect(await chart('Tren kepatuhan IPL 12 bulan')).toBeInTheDocument();
    expect(await chart('Kas masuk dan keluar 6 bulan')).toBeInTheDocument();
    expect(await chart('Status tagihan IPL bulan ini')).toBeInTheDocument();
    expect(await chart('Tunggakan terbanyak per blok')).toBeInTheDocument();
    expect(await chart('Penduduk per RT')).toBeInTheDocument();
    expect(await chart('Penduduk menurut kelompok usia')).toBeInTheDocument();
    expect(await chart('Tiket perawatan menurut status')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Laporan warga menurut status' })).not.toBeInTheDocument();
  });

  it('describes a chart in text and offers the same data as a table', async () => {
    const user = userEvent.setup();
    renderFor('bendahara');
    const figure = await chart('Tren kepatuhan IPL 12 bulan');
    expect(within(figure).getByText(/Kepatuhan IPL 80% pada Nov 26 dan 88% pada Des 26/)).toBeInTheDocument();
    await user.click(within(figure).getByRole('button', { name: 'Lihat sebagai tabel' }));
    const region = within(figure).getByRole('region', { name: 'Tabel tren kepatuhan 12 bulan' });
    expect(within(region).getByRole('columnheader', { name: 'Kepatuhan' })).toBeInTheDocument();
    expect(within(region).getAllByRole('row')).toHaveLength(3);
  });

  it('offers no announcement composer and quick access follows treasurer priorities', async () => {
    renderFor('bendahara');
    const quick = (await heading('Akses cepat', 2)).closest('section') as HTMLElement;
    const labels = within(quick)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(labels.slice(0, 3)).toEqual(['Verifikasi Pembayaran', 'Tagihan IPL', 'Transaksi Kas']);
    expect(labels.length).toBeLessThanOrEqual(8);
    expect(screen.queryByRole('link', { name: /Buat pengumuman/ })).not.toBeInTheDocument();
    expect(mocks.getUpcomingAgenda).toHaveBeenCalledTimes(1);
    expect(mocks.getUpcomingAgenda).toHaveBeenCalledWith(expect.any(String), 'meeting');
  });

  it('shows a retry button inside a chart that failed to load', async () => {
    const user = userEvent.setup();
    mocks.getResidentCashSummary.mockRejectedValueOnce(new Error('boom'));
    renderFor('bendahara');
    expect(await screen.findByText('Grafik tidak dapat dimuat.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Kas masuk dan keluar 6 bulan', level: 3 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(await chart('Kas masuk dan keluar 6 bulan')).toBeInTheDocument();
    expect(mocks.getResidentCashSummary).toHaveBeenCalledTimes(2);
  });
});

describe('AdminHomePage for the secretary', () => {
  it('shows community KPIs and charts but nothing about arrears', async () => {
    renderFor('sekretaris');
    expect(await screen.findByText('Laporan warga baru')).toBeInTheDocument();
    expect(await chart('Laporan warga menurut status')).toBeInTheDocument();
    expect(await chart('Kas masuk dan keluar 6 bulan')).toBeInTheDocument();
    expect(screen.queryByText('Total tunggakan')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Tunggakan terbanyak per blok' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Tren kepatuhan IPL 12 bulan' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Lihat dasbor kepatuhan' })).not.toBeInTheDocument();
    expect(mocks.getComplianceDashboard).not.toHaveBeenCalled();
  });

  it('may create announcements and sees the events agenda too', async () => {
    renderFor('sekretaris');
    expect(await screen.findByRole('link', { name: /Buat pengumuman/ })).toHaveAttribute('href', '/admin/pengumuman');
    expect(mocks.getUpcomingAgenda).toHaveBeenCalledWith(expect.any(String), 'event');
    expect(mocks.getUpcomingAgenda).toHaveBeenCalledWith(expect.any(String), 'meeting');
  });
});

describe('AdminHomePage for the RT head', () => {
  it('says the numbers are limited to the RT and skips cash and security data', async () => {
    renderFor('ketua_rt', ['rt-1']);
    expect(await screen.findByText(/dibatasi pada RT yang Anda pimpin/)).toBeInTheDocument();
    expect(await heading('Keluarga menunggu verifikasi')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Verifikasi keluarga' })).toBeInTheDocument();
    expect(mocks.getComplianceDashboard).toHaveBeenCalled();
    expect(mocks.getResidentCashSummary).not.toHaveBeenCalled();
    expect(screen.queryByText('Saldo kas')).not.toBeInTheDocument();
    expect(screen.queryByText('Tamu di dalam')).not.toBeInTheDocument();
  });

  it('skips the per-RT comparison when only one RT is in scope', async () => {
    mocks.getDashboardPopulation.mockResolvedValue({ ...population, by_rt: population.by_rt.slice(0, 1) });
    renderFor('ketua_rt', ['rt-1']);
    expect(await chart('Penduduk menurut kelompok usia')).toBeInTheDocument();
    expect(screen.queryByRole('figure', { name: 'Penduduk per RT' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Penduduk per RT' })).not.toBeInTheDocument();
  });

  it('does not show the scope note to estate-wide roles', async () => {
    renderFor('bendahara');
    await chart('Tren kepatuhan IPL 12 bulan');
    expect(screen.queryByText(/dibatasi pada RT yang Anda pimpin/)).not.toBeInTheDocument();
  });
});

describe('AdminHomePage for the security coordinator', () => {
  it('shows security KPIs and no finance data', async () => {
    renderFor('koordinator_security');
    expect(await screen.findByText('Alarm darurat aktif')).toBeInTheDocument();
    expect(await screen.findByText('Tamu di dalam')).toBeInTheDocument();
    expect(screen.getByText('Security bertugas')).toBeInTheDocument();
    expect(screen.queryByText('Total tunggakan')).not.toBeInTheDocument();
    expect(screen.queryByText('Saldo kas')).not.toBeInTheDocument();
    expect(mocks.getComplianceDashboard).not.toHaveBeenCalled();
    expect(mocks.getResidentCashSummary).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'Lihat dasbor kepatuhan' })).not.toBeInTheDocument();
    expect(await chart('Laporan warga menurut status')).toBeInTheDocument();
  });
});

describe('latest announcements panel', () => {
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

  it('lists the latest published announcements with category, relative and absolute date, and a pin marker', async () => {
    mocks.getLatestAnnouncements.mockResolvedValue([
      {
        id: 'n1',
        title: 'Kerja bakti Minggu',
        category: 'cleanliness',
        is_pinned: true,
        published_at: daysAgo(5),
        created_at: daysAgo(6),
      },
      {
        id: 'n2',
        title: 'Jadwal ronda baru',
        category: 'security',
        is_pinned: false,
        published_at: null,
        created_at: daysAgo(1),
      },
    ]);
    renderFor('ketua_rw');
    const panel = (await heading('Pengumuman terbaru', 2)).closest('section') as HTMLElement;
    const items = await within(panel).findAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText('Kerja bakti Minggu')).toBeInTheDocument();
    expect(within(items[0]!).getByLabelText('Disematkan')).toBeInTheDocument();
    expect(items[0]!.textContent).toMatch(/Kebersihan · 5 hari yang lalu · \d{1,2} \w{3} \d{4}/);
    expect(items[0]!.querySelector('time')).toHaveAttribute('datetime');
    expect(within(items[1]!).queryByLabelText('Disematkan')).not.toBeInTheDocument();
    expect(items[1]!.textContent).toContain('Keamanan · kemarin');
    expect(within(items[0]!).getByRole('link')).toHaveAttribute('href', '/admin/pengumuman');
    expect(within(panel).getByRole('link', { name: /Buat pengumuman/ })).toBeInTheDocument();
  });

  it('shows an empty state and a retry button on error', async () => {
    const user = userEvent.setup();
    mocks.getLatestAnnouncements.mockResolvedValueOnce([]);
    const { unmount } = renderFor('ketua_rw');
    expect(await screen.findByText('Belum ada pengumuman yang terbit.')).toBeInTheDocument();
    unmount();

    mocks.getLatestAnnouncements.mockRejectedValueOnce(new Error('boom')).mockResolvedValue([]);
    renderFor('ketua_rw');
    expect(await screen.findByText('Pengumuman tidak dapat dimuat.')).toBeInTheDocument();
    const panel = screen.getByRole('heading', { name: 'Pengumuman terbaru' }).closest('section') as HTMLElement;
    await user.click(within(panel).getByRole('button', { name: 'Coba lagi' }));
    expect(await screen.findByText('Belum ada pengumuman yang terbit.')).toBeInTheDocument();
  });
});

describe('agenda panel', () => {
  it('merges meetings and activities by start time and keeps five', async () => {
    const at = (day: number) => `2026-12-${String(day).padStart(2, '0')}T03:00:00Z`;
    mocks.getUpcomingAgenda.mockImplementation(async (_estate: string, kind: string) =>
      kind === 'meeting'
        ? [
            { id: 'm1', kind: 'meeting', title: 'Rapat bulanan', startAt: at(20), location: 'Balai warga' },
            { id: 'm2', kind: 'meeting', title: 'Rapat anggaran', startAt: at(28), location: null },
          ]
        : [
            { id: 'e1', kind: 'event', title: 'Senam pagi', startAt: at(18), location: null },
            { id: 'e2', kind: 'event', title: 'Bazar', startAt: at(22), location: null },
            { id: 'e3', kind: 'event', title: 'Lomba 17an', startAt: at(24), location: null },
            { id: 'e4', kind: 'event', title: 'Pengajian', startAt: at(26), location: null },
          ],
    );
    renderFor('ketua_rw');
    const panel = (await heading('Agenda', 2)).closest('section') as HTMLElement;
    const titles = await waitFor(() => {
      const found = within(panel)
        .getAllByRole('listitem')
        .map((item) => item.textContent ?? '');
      expect(found).toHaveLength(5);
      return found;
    });
    expect(titles[0]).toContain('Senam pagi');
    expect(titles[1]).toContain('Rapat bulanan');
    expect(titles[1]).toContain('Balai warga');
    expect(titles.some((title) => title.includes('Rapat anggaran'))).toBe(false);
  });
});
