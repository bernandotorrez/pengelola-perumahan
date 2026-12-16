import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentExemptionsPage } from './ComponentExemptionsPage';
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

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock('@/features/structure/api', () => ({
  listUnits: vi.fn(async () => [
    { id: 'u-c12', label: 'C-12' },
    { id: 'u-a1', label: 'A-1' },
  ]),
}));

vi.mock('./api', () => ({
  listExemptions: vi.fn(),
  listBillingComponents: vi.fn(),
  listBillingRates: vi.fn(),
  addExemption: vi.fn(async () => ['new-ex']),
  revokeExemption: vi.fn(async () => undefined),
}));

const component = (id: string, name: string, sort: number) => ({
  id,
  estate_id: 'est-1',
  code: id,
  name,
  sort_order: sort,
  is_active: true,
  created_at: `2026-01-0${sort}`,
});
const rate = (id: string, componentId: string, amount: number) => ({
  id,
  estate_id: 'est-1',
  bill_type: 'ipl' as const,
  component_id: componentId,
  amount,
  effective_from: '2026-01-01',
  note: null,
  created_by: null,
  created_at: '2026-01-01',
});
const exemption = (id: string, revoked: boolean) => ({
  id,
  estate_id: 'est-1',
  unit_id: 'u-c12',
  unit_label: 'C-12',
  component_id: 'c-sam',
  valid_from: '2026-01-01',
  valid_until: null,
  reason: 'Rumah belum dihuni',
  created_by: 'bend-1',
  created_at: '2026-12-01T00:00:00Z',
  revoked_at: revoked ? '2026-12-05T00:00:00Z' : null,
  revoked_by: revoked ? 'bend-1' : null,
});

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <ComponentExemptionsPage />
    </QueryClientProvider>,
  );
}

describe('ComponentExemptionsPage', () => {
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
    vi.mocked(billingApi.listExemptions).mockResolvedValue([
      exemption('ex-1', false),
      exemption('ex-2', true),
    ]);
  });

  it('lists exemptions with their unit, component, reason and status', async () => {
    renderPage();
    const rows = await screen.findAllByRole('row');
    expect(within(rows[1]!).getByText('C-12')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Iuran Sampah')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Rumah belum dihuni')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Aktif')).toBeInTheDocument();
    expect(within(rows[2]!).getByText('Dicabut')).toBeInTheDocument();
  });

  it('labels an exemption that starts in a later month as scheduled and still revocable', async () => {
    vi.mocked(billingApi.listExemptions).mockResolvedValue([
      { ...exemption('ex-3', false), valid_from: '2099-01-01' },
    ]);
    renderPage();
    expect(await screen.findByText('Terjadwal')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Cabut pengecualian/ })).toBeInTheDocument();
  });

  it('only offers to revoke exemptions that are still active', async () => {
    renderPage();
    await screen.findByText('Aktif');
    expect(screen.getAllByRole('button', { name: /^Cabut pengecualian/ })).toHaveLength(1);
  });

  it('adds an exemption and previews the reduced bill', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Aktif');
    await user.click(screen.getByRole('button', { name: 'Tambah pengecualian' }));
    const dialog = await screen.findByRole('dialog');

    await user.click(within(dialog).getByRole('combobox', { name: /Rumah/ }));
    await user.click(await screen.findByRole('option', { name: 'A-1' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Iuran Sampah' }));
    await user.type(within(dialog).getByLabelText(/Alasan/), 'Rumah belum ditempati');

    expect(within(dialog).getByTestId('exemption-preview')).toHaveTextContent(/115\.000/);

    await user.click(within(dialog).getByRole('button', { name: 'Simpan pengecualian' }));
    await waitFor(() => expect(billingApi.addExemption).toHaveBeenCalledTimes(1));
    expect(billingApi.addExemption).toHaveBeenCalledWith({
      unitId: 'u-a1',
      componentIds: ['c-sam'],
      validFrom: expect.stringMatching(/^\d{4}-\d{2}-01$/),
      validUntil: null,
      reason: 'Rumah belum ditempati',
    });
  });

  it('does not allow a reason shorter than five characters', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Aktif');
    await user.click(screen.getByRole('button', { name: 'Tambah pengecualian' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: /Rumah/ }));
    await user.click(await screen.findByRole('option', { name: 'A-1' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Iuran Sampah' }));
    await user.type(within(dialog).getByLabelText(/Alasan/), 'abc');
    expect(within(dialog).getByRole('button', { name: 'Simpan pengecualian' })).toBeDisabled();
  });

  it('counts exemptions the house already has in the preview', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Aktif');
    await user.click(screen.getByRole('button', { name: 'Tambah pengecualian' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: /Rumah/ }));
    await user.click(await screen.findByRole('option', { name: 'C-12' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Iuran Kas' }));
    // C-12 is already exempt from Sampah: 150.000 - 20.000 - 35.000
    expect(within(dialog).getByTestId('exemption-preview')).toHaveTextContent(/95\.000/);
  });

  it('explains and blocks an exemption that overlaps an active one', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Aktif');
    await user.click(screen.getByRole('button', { name: 'Tambah pengecualian' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('combobox', { name: /Rumah/ }));
    await user.click(await screen.findByRole('option', { name: 'C-12' }));
    await user.click(within(dialog).getByRole('checkbox', { name: 'Iuran Sampah' }));
    await user.type(within(dialog).getByLabelText(/Alasan/), 'Rumah belum ditempati');
    expect(within(dialog).getByText(/sudah dikecualikan dari Iuran Sampah/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Simpan pengecualian' })).toBeDisabled();
  });

  it('always says that bills already issued do not change', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Aktif');
    await user.click(screen.getByRole('button', { name: 'Tambah pengecualian' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/sudah terbit \(termasuk bayar di muka\) tidak berubah/)).toBeInTheDocument();
  });

  it('revokes an active exemption after confirmation', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole('button', { name: 'Cabut pengecualian C-12 Iuran Sampah' }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Cabut' }));
    await waitFor(() => expect(billingApi.revokeExemption).toHaveBeenCalledWith('ex-1'));
  });
});
