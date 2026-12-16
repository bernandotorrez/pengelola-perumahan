import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentReportPage } from './ComponentReportPage';
import * as billingApi from './api';

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>(
    '@tanstack/react-router',
  );
  return {
    ...actual,
    Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
      <a href={to}>{children}</a>
    ),
  };
});

vi.mock('./api', () => ({
  getComponentReport: vi.fn(),
}));

const row = (
  period: string,
  id: string | null,
  name: string | null,
  billed: number,
  paid: number,
  outstanding: number,
  waived = 0,
) => ({
  period,
  component_id: id,
  component_name: name,
  billed,
  paid,
  outstanding,
  waived,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ComponentReportPage />
    </QueryClientProvider>,
  );
}

describe('ComponentReportPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(billingApi.getComponentReport).mockResolvedValue([
      row('2026-11-01', null, null, 150000, 150000, 0),
      row('2026-12-01', 'c-kas', 'Iuran Kas', 100000, 40000, 60000),
      row('2026-12-01', 'c-sam', 'Iuran Sampah', 50000, 20000, 30000),
    ]);
  });

  it('shows one row per month and component, with old bills as "Tanpa rincian"', async () => {
    renderPage();
    expect(await screen.findByText('Iuran Kas')).toBeInTheDocument();
    expect(screen.getByText('Iuran Sampah')).toBeInTheDocument();
    expect(screen.getByText('Tanpa rincian (tagihan lama)')).toBeInTheDocument();
  });

  it('totals billed, paid and outstanding over the whole range', async () => {
    renderPage();
    const total = await screen.findByRole('row', { name: /^Total/ });
    expect(within(total).getByText(/300\.000/)).toBeInTheDocument();
    expect(within(total).getByText(/210\.000/)).toBeInTheDocument();
    expect(within(total).getByText(/90\.000/)).toBeInTheDocument();
  });

  it('asks for the last six months by default', async () => {
    renderPage();
    await screen.findByText('Iuran Kas');
    expect(billingApi.getComponentReport).toHaveBeenCalledWith(
      expect.stringMatching(/^\d{4}-\d{2}-01$/),
      expect.stringMatching(/^\d{4}-\d{2}-01$/),
    );
  });

  it('refuses a range longer than 24 months without calling the server', async () => {
    renderPage();
    await screen.findByText('Iuran Kas');
    vi.mocked(billingApi.getComponentReport).mockClear();
    fireEvent.change(screen.getByLabelText('Dari bulan'), { target: { value: '2020-01' } });
    expect(await screen.findByText('Rentang laporan maksimal 24 bulan.')).toBeInTheDocument();
    expect(billingApi.getComponentReport).not.toHaveBeenCalled();
  });

  it('asks for both months when one is cleared', async () => {
    renderPage();
    await screen.findByText('Iuran Kas');
    fireEvent.change(screen.getByLabelText('Dari bulan'), { target: { value: '' } });
    expect(await screen.findByText('Pilih bulan awal dan bulan akhir.')).toBeInTheDocument();
  });

  it('shows an empty state when there are no bills in the range', async () => {
    vi.mocked(billingApi.getComponentReport).mockResolvedValue([]);
    renderPage();
    expect(await screen.findByText('Belum ada tagihan pada rentang ini')).toBeInTheDocument();
  });

  it('shows an error instead of zero figures when the report cannot be loaded', async () => {
    vi.mocked(billingApi.getComponentReport).mockRejectedValue(new Error('boom'));
    renderPage();
    expect(await screen.findByText('Laporan tidak dapat dimuat.')).toBeInTheDocument();
    expect(screen.queryByText('Total ditagih')).not.toBeInTheDocument();
  });
});
