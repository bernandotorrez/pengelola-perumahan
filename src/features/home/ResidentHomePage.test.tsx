import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '@/app/i18n';
import type { AppClaims } from '@/features/auth/types';
import { makeClaims } from '@/test/factories';
import { ResidentHomePage } from './ResidentHomePage';

const mocks = vi.hoisted(() => ({
  claims: null as unknown as AppClaims,
  getHomeIdentity: vi.fn(),
  getCurrentIpl: vi.fn(),
  getOpenLevyBills: vi.fn(),
  getOnDutySecurity: vi.fn(),
  getBillSnapshot: vi.fn(),
  getCashSnapshot: vi.fn(),
  countMyActiveReports: vi.fn(),
  listLatestAnnouncements: vi.fn(),
  listEventsThisWeek: vi.fn(),
  getOpenPollForMyHouse: vi.fn(),
}));

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ session: { user: { id: 'user-1' } }, claims: mocks.claims }),
}));
vi.mock('@/features/meetings/MyMeetingActions', () => ({ MyMeetingActions: () => null }));
vi.mock('./SecurityPostContact', () => ({
  SecurityPostContact: () => <a href="tel:+6281200000000">Telepon Pos Security</a>,
}));
vi.mock('./api', () => ({
  getHomeIdentity: mocks.getHomeIdentity,
  getCurrentIpl: mocks.getCurrentIpl,
  getOpenLevyBills: mocks.getOpenLevyBills,
  getOnDutySecurity: mocks.getOnDutySecurity,
}));
vi.mock('./residentDashboardApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./residentDashboardApi')>()),
  getBillSnapshot: mocks.getBillSnapshot,
  getCashSnapshot: mocks.getCashSnapshot,
  countMyActiveReports: mocks.countMyActiveReports,
  listLatestAnnouncements: mocks.listLatestAnnouncements,
  listEventsThisWeek: mocks.listEventsThisWeek,
  getOpenPollForMyHouse: mocks.getOpenPollForMyHouse,
}));
vi.mock('@tanstack/react-router', async () => {
  const actual =
    await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return {
    ...actual,
    Link: ({
      children,
      to,
      params,
      ...rest
    }: {
      children: React.ReactNode;
      to: string;
      params?: Record<string, string>;
    }) => (
      <a href={params ? to.replace('$id', params.id ?? '') : to} {...rest}>
        {children}
      </a>
    ),
  };
});

const series = Array.from({ length: 12 }, (_, index) => ({
  period: `2026-${String(index + 1).padStart(2, '0')}-01`,
  paid: index < 10 ? 1 : 0,
  pending: index === 10 ? 1 : 0,
  unpaid: index === 11 ? 1 : 0,
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ResidentHomePage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) {
    if (typeof mock === 'function') mock.mockReset();
  }
  mocks.claims = makeClaims();
  mocks.getHomeIdentity.mockResolvedValue({
    name: 'Bu Sari',
    unit: { id: 'unit-c12', label: 'C-12', rts: { number: 3 } },
  });
  mocks.getCurrentIpl.mockResolvedValue({ amount: 150_000, due_date: '2026-12-10', status: 'unpaid' });
  mocks.getOpenLevyBills.mockResolvedValue([]);
  mocks.getOnDutySecurity.mockResolvedValue([
    { full_name: 'Pak Joko', post_name: 'Pos 1', start_at: '2026-12-14T00:00:00Z' },
  ]);
  mocks.getBillSnapshot.mockResolvedValue({
    balance: {
      unit_id: 'unit-c12',
      unpaid_count: 2,
      unpaid_total: 300_000,
      pending_total: 150_000,
      waiver_pending_total: 0,
      credit_balance: 50_000,
    },
    series,
    verifyingCount: 1,
  });
  mocks.getCashSnapshot.mockResolvedValue({
    series: Array.from({ length: 6 }, (_, index) => ({
      period: `2026-${String(index + 7).padStart(2, '0')}-01`,
      income: 1_000_000,
      expense: 400_000,
    })),
    balance: 25_150_000,
    totalIn: 6_000_000,
    totalOut: 2_400_000,
  });
  mocks.countMyActiveReports.mockResolvedValue(2);
  mocks.listLatestAnnouncements.mockResolvedValue([
    {
      id: 'a-1',
      title: 'Kerja bakti Minggu',
      category: 'event',
      is_pinned: true,
      published_at: '2026-12-13T01:00:00Z',
      created_at: '2026-12-13T01:00:00Z',
    },
  ]);
  mocks.listEventsThisWeek.mockResolvedValue([
    {
      id: 'e-1',
      title: 'Senam pagi',
      start_at: '2026-12-15T23:00:00Z',
      location: 'Lapangan',
      rsvp_enabled: true,
      category: 'sports',
    },
  ]);
  mocks.getOpenPollForMyHouse.mockResolvedValue({
    id: 'p-1',
    title: 'Perbaikan gerbang utama',
    closes_at: '2026-12-20T10:00:00Z',
  });
});

describe('ResidentHomePage', () => {
  it('shows the full dashboard to a resident with a home', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { level: 1, name: /Bu Sari/ })).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Bayar sekarang' })).toHaveAttribute(
      'href',
      '/tagihan/bayar',
    );

    const chips = await screen.findByRole('list', { name: 'Status tagihan rumah Anda' });
    expect(within(chips).getByText('2 tagihan belum dibayar')).toBeInTheDocument();
    expect(within(chips).getByText('1 sedang diverifikasi')).toBeInTheDocument();
    const summary = screen.getByRole('region', { name: 'Ringkasan' });
    expect(within(summary).getByText('Tagihan belum dibayar')).toBeInTheDocument();
    expect(within(summary).getByText('Saldo deposit')).toBeInTheDocument();
    expect(await within(summary).findByText('Laporan saya diproses')).toBeInTheDocument();

    const quick = screen.getByRole('region', { name: 'Akses cepat' });
    expect(within(quick).getByRole('link', { name: /Tamu/ })).toHaveAttribute('href', '/tamu');
    expect(await screen.findByRole('link', { name: /Kerja bakti Minggu/ })).toHaveAttribute(
      'href',
      '/info/a-1',
    );

    expect(
      await screen.findByRole('heading', { level: 3, name: 'Riwayat iuran 12 bulan' }),
    ).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 3, name: 'Kas lingkungan' })).toBeInTheDocument();
    expect(screen.getByText(/Saldo kas lingkungan Rp\s25\.150\.000/)).toBeInTheDocument();

    expect(await screen.findByText('Senam pagi')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Konfirmasi hadir: Senam pagi' })).toHaveAttribute(
      'href',
      '/kegiatan/e-1',
    );
    expect(await screen.findByRole('link', { name: 'Beri suara' })).toHaveAttribute('href', '/voting');
    expect(await screen.findByText(/Pak Joko/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Telepon Pos Security' })).toHaveAttribute(
      'href',
      'tel:+6281200000000',
    );
  });

  it('lists incidental levies that are open for payment, with their own amount', async () => {
    mocks.getOpenLevyBills.mockResolvedValue([
      { id: 'b-1', description: 'Iuran HUT RI 2027', amount: 50_000, due_date: '2027-08-10' },
      { id: 'b-2', description: 'Iuran Maulid Nabi', amount: 25_000, due_date: '2027-09-01' },
    ]);
    renderPage();
    const card = await screen.findByRole('region', { name: 'Iuran insidental' });
    expect(within(card).getByText('Iuran HUT RI 2027')).toBeInTheDocument();
    expect(within(card).getByText('Iuran Maulid Nabi')).toBeInTheDocument();
    expect(within(card).getAllByText(/sudah dibuka untuk dibayar/)).toHaveLength(2);
    expect(within(card).getByText(/Rp\s*50\.000/)).toBeInTheDocument();
    expect(within(card).getByText(/Rp\s*25\.000/)).toBeInTheDocument();
    expect(within(card).getByText(/Jatuh tempo 10 Agt 2027/)).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Bayar Iuran HUT RI 2027' })).toHaveAttribute(
      'href',
      '/tagihan/bayar',
    );
  });

  it('shows no levy card when nothing incidental is open', async () => {
    renderPage();
    await screen.findByRole('heading', { level: 1, name: /Bu Sari/ });
    expect(screen.queryByRole('region', { name: 'Iuran insidental' })).not.toBeInTheDocument();
  });

  it('announces a bill that was opened for a coming month', async () => {
    mocks.getCurrentIpl.mockResolvedValue({
      amount: 150_000,
      due_date: '2099-01-01',
      status: 'unpaid',
      period: '2099-01-01',
    });
    renderPage();
    expect(await screen.findByText('IPL Januari 2099')).toBeInTheDocument();
    expect(screen.getByText('Tagihan Januari 2099 sudah dibuka untuk dibayar.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bayar sekarang' })).toHaveAttribute('href', '/tagihan/bayar');
  });

  it('calls a bill the resident added early what it is, not an opened bill', async () => {
    mocks.getCurrentIpl.mockResolvedValue({
      amount: 150_000,
      due_date: '2099-01-10',
      status: 'unpaid',
      period: '2099-01-01',
      is_advance: true,
    });
    renderPage();
    expect(await screen.findByText('IPL Januari 2099')).toBeInTheDocument();
    expect(screen.queryByText('Tagihan Januari 2099 sudah dibuka untuk dibayar.')).not.toBeInTheDocument();
    expect(screen.getByText('Ini tagihan bayar di muka yang Anda tambahkan sendiri.')).toBeInTheDocument();
  });

  it('does not announce a bill of the current or an earlier month as newly opened', async () => {
    mocks.getCurrentIpl.mockResolvedValue({
      amount: 150_000,
      due_date: '2000-01-10',
      status: 'unpaid',
      period: '2000-01-01',
    });
    renderPage();
    expect(await screen.findByText('IPL Januari 2000')).toBeInTheDocument();
    expect(screen.queryByText(/sudah dibuka untuk dibayar/)).not.toBeInTheDocument();
  });

  it('offers a table instead of the bill chart', async () => {
    const user = userEvent.setup();
    renderPage();
    const heading = await screen.findByRole('heading', { level: 3, name: 'Riwayat iuran 12 bulan' });
    const card = heading.closest('figure');
    expect(card).not.toBeNull();
    expect(
      within(card as HTMLElement).getByText(
        'Dalam 12 bulan terakhir: 10 tagihan lunas, 1 sedang diverifikasi, 1 belum dibayar.',
      ),
    ).toBeInTheDocument();
    await user.click(within(card as HTMLElement).getByRole('button', { name: 'Lihat sebagai tabel' }));
    expect(
      within(card as HTMLElement).getByRole('columnheader', { name: 'Belum dibayar' }),
    ).toBeInTheDocument();
    expect(within(card as HTMLElement).getAllByRole('row')).toHaveLength(13);
  });

  it('shows a chart error with a retry button instead of crashing', async () => {
    const user = userEvent.setup();
    mocks.getCashSnapshot.mockRejectedValueOnce(new Error('boom'));
    renderPage();
    const retry = await screen.findByRole('button', { name: 'Muat ulang grafik' });
    await user.click(retry);
    expect(await screen.findByRole('heading', { level: 3, name: 'Kas lingkungan' })).toBeInTheDocument();
  });

  it('does not query house data for a resident without a home', async () => {
    mocks.getHomeIdentity.mockResolvedValue({ name: 'Pak Budi', unit: undefined });
    mocks.claims = makeClaims({ household_id: null, occupied_unit_ids: [] });
    renderPage();

    expect(await screen.findByText('Belum ada rumah terhubung.')).toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 3, name: 'Kas lingkungan' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Ringkasan' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Riwayat iuran 12 bulan' })).not.toBeInTheDocument();
    expect(mocks.getBillSnapshot).not.toHaveBeenCalled();
    expect(mocks.getOpenPollForMyHouse).not.toHaveBeenCalled();
    expect(mocks.getCurrentIpl).not.toHaveBeenCalled();
  });

  it('explains a board account without a home and points to the board dashboard', async () => {
    mocks.getHomeIdentity.mockResolvedValue({ name: 'Admin KIR 2', unit: undefined });
    mocks.claims = makeClaims({ roles: ['super_admin'], household_id: null, occupied_unit_ids: [] });
    renderPage();

    expect(await screen.findByText(/tidak terhubung ke rumah mana pun/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Buka dasbor pengurus' })).toHaveAttribute('href', '/admin');
    expect(screen.queryByText('Belum ada rumah terhubung.')).not.toBeInTheDocument();
  });

  it('shows an owner-only account just bills, announcements and safe shortcuts', async () => {
    mocks.claims = makeClaims({
      roles: [],
      household_id: null,
      occupied_unit_ids: [],
      owned_unit_ids: ['unit-c12'],
    });
    renderPage();

    expect(
      await screen.findByRole('heading', { level: 3, name: 'Riwayat iuran 12 bulan' }),
    ).toBeInTheDocument();
    const summary = screen.getByRole('region', { name: 'Ringkasan' });
    expect(await within(summary).findByText('Tagihan belum dibayar')).toBeInTheDocument();
    expect(within(summary).queryByText('Laporan saya diproses')).not.toBeInTheDocument();

    const quick = screen.getByRole('region', { name: 'Akses cepat' });
    expect(within(quick).getByRole('link', { name: /Tagihan/ })).toHaveAttribute('href', '/tagihan');
    expect(within(quick).getByRole('link', { name: /Notifikasi/ })).toBeInTheDocument();
    expect(within(quick).queryByRole('link', { name: /Tamu/ })).not.toBeInTheDocument();

    expect(screen.queryByRole('heading', { name: 'Kas lingkungan' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Kegiatan minggu ini' })).not.toBeInTheDocument();
    await waitFor(() => expect(mocks.listLatestAnnouncements).toHaveBeenCalled());
    expect(mocks.getCashSnapshot).not.toHaveBeenCalled();
    expect(mocks.countMyActiveReports).not.toHaveBeenCalled();
    expect(mocks.listEventsThisWeek).not.toHaveBeenCalled();
    expect(mocks.getOpenPollForMyHouse).not.toHaveBeenCalled();
  });
});
