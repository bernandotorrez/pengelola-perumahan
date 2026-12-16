import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BillingRatesPage } from './BillingRatesPage';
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

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: { estate_id: 'est-1', roles: ['bendahara'], rt_scopes: [] } }),
}));

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const component = (id: string, name: string, sort: number, active = true) => ({
  id,
  estate_id: 'est-1',
  code: id,
  name,
  sort_order: sort,
  is_active: active,
  created_at: `2026-01-0${sort}`,
});
const rate = (id: string, componentId: string, amount: number) => ({
  id,
  estate_id: 'est-1',
  bill_type: 'ipl' as const,
  component_id: componentId,
  amount,
  effective_from: '2026-01-01',
  note: 'Tarif awal',
  created_by: 'bend-1',
  created_at: '2026-01-01',
});

vi.mock('@/features/finance/api', () => ({
  getFinanceSettings: vi.fn(async () => ({ ipl_issue_day: 1, ipl_due_day: 10, ipl_auto_issue: true })),
  updateFinanceSettings: vi.fn(async () => undefined),
}));

vi.mock('./api', () => ({
  hasIplBillsForPeriod: vi.fn(async () => false),
  listBillingComponents: vi.fn(),
  listBillingRates: vi.fn(),
  upsertBillingComponent: vi.fn(async () => 'new-component'),
  setBillingRates: vi.fn(async () => 3),
  generateMonthlyBills: vi.fn(async () => 60),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <BillingRatesPage />
    </QueryClientProvider>,
  );
}

describe('BillingRatesPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(billingApi.listBillingComponents).mockResolvedValue([
      component('c-kas', 'Iuran Kas', 1),
      component('c-sec', 'Iuran Security', 2),
      component('c-sam', 'Iuran Sampah', 3),
    ]);
    vi.mocked(billingApi.listBillingRates).mockResolvedValue([
      rate('r-1', 'c-kas', 20000),
      rate('r-2', 'c-sec', 95000),
      rate('r-3', 'c-sam', 35000),
    ]);
  });

  it('shows the automatic issue schedule next to the manual button', async () => {
    renderPage();
    expect(await screen.findByText('Jadwal terbit otomatis')).toBeInTheDocument();
    expect(await screen.findByLabelText('Tanggal terbit')).toHaveValue('1');
    expect(screen.getByRole('button', { name: 'Terbitkan Tagihan Bulan Ini' })).toBeInTheDocument();
  });

  it('lists each component with its current rate and the full IPL total', async () => {
    renderPage();
    expect(await screen.findByLabelText('Nominal Iuran Kas')).toHaveValue('20.000');
    expect(screen.getByLabelText('Nominal Iuran Security')).toHaveValue('95.000');
    expect(screen.getByLabelText('Nominal Iuran Sampah')).toHaveValue('35.000');
    expect(screen.getByTestId('rate-total')).toHaveTextContent(/150\.000/);
  });

  it('recomputes the total when a rate changes and saves every component at once', async () => {
    const user = userEvent.setup();
    renderPage();
    const security = await screen.findByLabelText('Nominal Iuran Security');
    await user.clear(security);
    await user.type(security, '100000');
    expect(screen.getByTestId('rate-total')).toHaveTextContent(/155\.000/);

    await user.click(screen.getByRole('button', { name: 'Simpan Rincian IPL' }));
    await waitFor(() => expect(billingApi.setBillingRates).toHaveBeenCalledTimes(1));
    expect(billingApi.setBillingRates).toHaveBeenCalledWith({
      effectiveFrom: expect.stringMatching(/^\d{4}-\d{2}-01$/),
      items: [
        { componentId: 'c-kas', amount: 20000 },
        { componentId: 'c-sec', amount: 100000 },
        { componentId: 'c-sam', amount: 35000 },
      ],
      note: '',
    });
  });

  it('blocks saving while a component has no amount', async () => {
    const user = userEvent.setup();
    renderPage();
    const sampah = await screen.findByLabelText('Nominal Iuran Sampah');
    await user.clear(sampah);
    expect(screen.getByRole('button', { name: 'Simpan Rincian IPL' })).toBeDisabled();
    expect(screen.getByText('Isi nominal semua komponen lebih dari nol.')).toBeInTheDocument();
  });

  it('creates a new component before saving the rates', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByLabelText('Nominal Iuran Kas');
    await user.click(screen.getByRole('button', { name: 'Tambah komponen' }));
    await user.type(screen.getByLabelText('Nama komponen baru 1'), 'Iuran Taman');
    await user.type(screen.getByLabelText('Nominal komponen baru 1'), '10000');
    expect(screen.getByTestId('rate-total')).toHaveTextContent(/160\.000/);

    await user.click(screen.getByRole('button', { name: 'Simpan Rincian IPL' }));
    await waitFor(() => expect(billingApi.setBillingRates).toHaveBeenCalledTimes(1));
    expect(billingApi.upsertBillingComponent).toHaveBeenCalledWith({ name: 'Iuran Taman' });
    expect(vi.mocked(billingApi.setBillingRates).mock.calls[0]?.[0].items).toContainEqual({
      componentId: 'new-component',
      amount: 10000,
    });
  });

  it('deactivates a component only after confirmation', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByLabelText('Nominal Iuran Sampah');
    await user.click(screen.getByRole('button', { name: 'Nonaktifkan Iuran Sampah' }));
    expect(billingApi.upsertBillingComponent).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Nonaktifkan' }));
    await waitFor(() =>
      expect(billingApi.upsertBillingComponent).toHaveBeenCalledWith({
        id: 'c-sam',
        isActive: false,
      }),
    );
  });

  it('renames a component without touching whether it is active', async () => {
    const user = userEvent.setup();
    renderPage();
    const name = await screen.findByLabelText('Nama Iuran Sampah');
    await user.clear(name);
    await user.type(name, 'Iuran Kebersihan');
    await user.click(screen.getByRole('button', { name: 'Simpan Rincian IPL' }));
    await waitFor(() => expect(billingApi.setBillingRates).toHaveBeenCalledTimes(1));
    expect(billingApi.upsertBillingComponent).toHaveBeenCalledWith({
      id: 'c-sam',
      name: 'Iuran Kebersihan',
    });
  });

  it('shows the full IPL in force for each rate change in the history', async () => {
    vi.mocked(billingApi.listBillingRates).mockResolvedValue([
      rate('r-1', 'c-kas', 20000),
      rate('r-2', 'c-sec', 95000),
      rate('r-3', 'c-sam', 35000),
      { ...rate('r-4', 'c-sec', 100000), effective_from: '2026-06-01', note: 'Naik' },
    ]);
    renderPage();
    const row = (await screen.findByText('Naik')).closest('tr')!;
    expect(within(row).getByText(/155\.000/)).toBeInTheDocument();
  });

  it('does not let the last active component be deactivated', async () => {
    vi.mocked(billingApi.listBillingComponents).mockResolvedValue([component('c-kas', 'Iuran Kas', 1)]);
    renderPage();
    await screen.findByLabelText('Nominal Iuran Kas');
    expect(screen.getByRole('button', { name: 'Nonaktifkan Iuran Kas' })).toBeDisabled();
  });

  it('keeps created components as rows with their amount when saving the rates fails', async () => {
    const user = userEvent.setup();
    vi.mocked(billingApi.setBillingRates).mockRejectedValueOnce(new Error('boom'));
    renderPage();
    await screen.findByLabelText('Nominal Iuran Kas');
    await user.click(screen.getByRole('button', { name: 'Tambah komponen' }));
    await user.type(screen.getByLabelText('Nama komponen baru 1'), 'Iuran Taman');
    await user.type(screen.getByLabelText('Nominal komponen baru 1'), '10000');

    vi.mocked(billingApi.listBillingComponents).mockResolvedValue([
      component('c-kas', 'Iuran Kas', 1),
      component('c-sec', 'Iuran Security', 2),
      component('c-sam', 'Iuran Sampah', 3),
      component('new-component', 'Iuran Taman', 4),
    ]);
    await user.click(screen.getByRole('button', { name: 'Simpan Rincian IPL' }));

    expect(await screen.findByLabelText('Nominal Iuran Taman')).toHaveValue('10.000');
    expect(screen.queryByLabelText('Nama komponen baru 1')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Simpan Rincian IPL' })).toBeEnabled();
  });

  it('shows the rate history with the breakdown and still generates monthly bills', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByText('Tarif awal')).toBeInTheDocument();
    expect(screen.getByText(/Iuran Security/, { selector: 'td *, td' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Terbitkan Tagihan Bulan Ini' }));
    expect(billingApi.generateMonthlyBills).toHaveBeenCalledWith(
      'est-1',
      expect.stringMatching(/^\d{4}-\d{2}-01$/),
    );
  });
});
