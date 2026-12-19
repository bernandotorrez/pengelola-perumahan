import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PlatformEstatesPage } from './PlatformEstatesPage';

const rpc = vi.fn();
const invoke = vi.fn();

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpc(...args),
    functions: { invoke: (...args: unknown[]) => invoke(...args) },
  },
}));

const KIR2_ID = '11111111-1111-4111-8111-111111111111';
const DEMO_ID = '22222222-2222-4222-8222-222222222222';

const estateRows = [
  {
    id: KIR2_ID,
    slug: 'kir2',
    name: 'Perumahan KIR 2',
    city: 'Bekasi',
    timezone: 'Asia/Jakarta',
    is_active: true,
    created_at: '2026-01-05T03:00:00Z',
    units_count: 120,
    active_households_count: 98,
    max_homes: 200,
  },
  {
    id: DEMO_ID,
    slug: 'demo',
    name: 'Perumahan Demo',
    city: '',
    timezone: 'Asia/Jakarta',
    is_active: false,
    created_at: '2026-02-01T03:00:00Z',
    units_count: 0,
    active_households_count: 0,
    max_homes: null,
  },
];

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <PlatformEstatesPage />
    </QueryClientProvider>,
  );
}

let listRows = estateRows;

beforeEach(() => {
  rpc.mockReset();
  invoke.mockReset();
  listRows = estateRows;
  rpc.mockImplementation(async (name: string, args?: Record<string, unknown>) => {
    if (name === 'platform_list_estates') return { data: listRows, error: null };
    if (name === 'platform_set_estate_active') {
      return { data: { id: args?.p_estate_id, is_active: args?.p_active }, error: null };
    }
    if (name === 'platform_set_estate_plan')
      return { data: { id: args?.p_estate_id }, error: null };
    if (name === 'platform_create_estate') {
      return {
        data: {
          id: '33333333-3333-4333-8333-333333333333',
          slug: args?.p_slug,
          name: args?.p_name,
          city: args?.p_city ?? null,
          timezone: args?.p_timezone,
          is_active: true,
        },
        error: null,
      };
    }
    return { data: null, error: null };
  });
});

describe('PlatformEstatesPage list', () => {
  it('shows the totals and one labelled row per estate, using only the platform RPCs', async () => {
    renderPage();
    const table = await screen.findByRole('table');

    expect(screen.getByRole('heading', { level: 1, name: 'Perumahan' })).toBeInTheDocument();
    const stats = screen.getByText('Total perumahan').closest('div');
    expect(stats).toHaveTextContent('2');
    expect(screen.getByText('Total rumah').closest('div')).toHaveTextContent('120');

    const kir2 = within(table).getByRole('row', { name: /Perumahan KIR 2/ });
    expect(within(kir2).getByText('Bekasi')).toHaveAttribute('data-label', 'Kota');
    expect(within(kir2).getByText('Aktif')).toBeInTheDocument();
    expect(within(kir2).getByText('98')).toHaveAttribute('data-label', 'KK aktif');
    expect(within(table).getByText('Nonaktif', { selector: 'span' })).toBeInTheDocument();
    expect(table).toHaveClass('sp-table', 'sp-table--stack');

    // Nothing but RPCs: the console never reads a domain table.
    expect(rpc.mock.calls.map((call) => call[0])).toEqual(['platform_list_estates']);
  });

  it('filters by name/slug and by status, announcing the result count', async () => {
    renderPage();
    await screen.findByRole('table');

    await userEvent.type(screen.getByRole('searchbox', { name: 'Cari nama atau slug' }), 'DEMO');
    expect(screen.queryByText('Perumahan KIR 2')).not.toBeInTheDocument();
    expect(screen.getByText('Perumahan Demo')).toBeInTheDocument();
    expect(screen.getByText('1 perumahan ditampilkan.')).toBeInTheDocument();

    await userEvent.clear(screen.getByRole('searchbox', { name: 'Cari nama atau slug' }));
    await userEvent.selectOptions(screen.getByLabelText('Status'), 'active');
    expect(screen.getByText('Perumahan KIR 2')).toBeInTheDocument();
    expect(screen.queryByText('Perumahan Demo')).not.toBeInTheDocument();

    await userEvent.type(screen.getByRole('searchbox', { name: 'Cari nama atau slug' }), 'zzz');
    expect(
      screen.getByText('Tidak ada perumahan yang cocok dengan pencarian.'),
    ).toBeInTheDocument();
  });

  it('shows an error with retry when the list cannot be loaded', async () => {
    rpc.mockImplementation(async () => ({
      data: null,
      error: { code: '42501', message: 'auth.mfa_required' },
    }));
    renderPage();
    expect(await screen.findByText('Daftar perumahan gagal dimuat.')).toBeInTheDocument();
    expect(screen.getByText(/belum memakai verifikasi dua langkah/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Coba lagi' })).toBeInTheDocument();
  });

  it('copies the estate link', async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    renderPage();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Salin tautan Perumahan KIR 2' }),
    );
    expect(writeText).toHaveBeenCalledWith(
      expect.stringMatching(/^https?:\/\/kir2\.localhost(:\d+)?$/),
    );
  });
});

describe('activate / deactivate', () => {
  it('asks for confirmation with the consequences before deactivating', async () => {
    renderPage();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Nonaktifkan Perumahan KIR 2' }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Nonaktifkan Perumahan KIR 2?')).toBeInTheDocument();
    expect(
      within(dialog).getByText(/kehilangan akses paling lama dalam 1 jam/),
    ).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('platform_set_estate_active', expect.anything());

    await userEvent.click(within(dialog).getByRole('button', { name: 'Nonaktifkan' }));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('platform_set_estate_active', {
        p_estate_id: KIR2_ID,
        p_active: false,
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('reactivates an inactive estate', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Aktifkan Perumahan Demo' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Aktifkan' }));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('platform_set_estate_active', {
        p_estate_id: DEMO_ID,
        p_active: true,
      }),
    );
  });

  it('shows the mapped error when the change is refused', async () => {
    renderPage();
    await screen.findByRole('table');
    rpc.mockImplementation(async (name: string) =>
      name === 'platform_set_estate_active'
        ? { data: null, error: { code: '42501', message: 'auth.mfa_required' } }
        : { data: listRows, error: null },
    );
    await userEvent.click(screen.getByRole('button', { name: 'Nonaktifkan Perumahan KIR 2' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Nonaktifkan' }));
    expect(await screen.findByText(/belum memakai verifikasi dua langkah/)).toBeInTheDocument();
  });
});

describe('create estate dialog', () => {
  async function openCreate() {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Buat perumahan' }));
    return screen.findByRole('dialog');
  }

  it('validates the slug live and shows the resulting address', async () => {
    const dialog = await openCreate();
    const slug = within(dialog).getByLabelText(/Slug \(alamat\)/);

    expect(within(dialog).getByText(/Alamat perumahan: .*slug/)).toBeInTheDocument();

    await userEvent.type(slug, 'Pondok-Indah');
    expect(slug).toHaveValue('pondok-indah');
    expect(within(dialog).getByText(/Alamat perumahan: .*pondok-indah/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();

    await userEvent.clear(slug);
    await userEvent.type(slug, 'admin');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('"admin" dicadangkan untuk sistem');
    expect(slug).toHaveAttribute('aria-invalid', 'true');

    await userEvent.clear(slug);
    await userEvent.type(slug, '-abc');
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Tidak boleh diawali atau diakhiri tanda hubung',
    );

    await userEvent.clear(slug);
    await userEvent.type(slug, 'a');
    expect(within(dialog).getByRole('alert')).toHaveTextContent('2 sampai 40 karakter');
  });

  it('does not call the database with invalid input and focuses the first invalid field', async () => {
    const dialog = await openCreate();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Buat perumahan' }));
    expect(within(dialog).getByLabelText(/Slug \(alamat\)/)).toHaveFocus();
    expect(rpc).not.toHaveBeenCalledWith('platform_create_estate', expect.anything());

    await userEvent.type(within(dialog).getByLabelText(/Slug \(alamat\)/), 'baru');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Buat perumahan' }));
    expect(within(dialog).getByLabelText(/Nama perumahan/)).toHaveFocus();
    expect(within(dialog).getByText('Nama harus 2 sampai 120 karakter.')).toBeInTheDocument();
  });

  it('creates the estate, then offers to invite the first admin straight away', async () => {
    const dialog = await openCreate();
    await userEvent.type(within(dialog).getByLabelText(/Slug \(alamat\)/), 'asri-1');
    await userEvent.type(within(dialog).getByLabelText(/Nama perumahan/), 'Perumahan Asri 1');
    await userEvent.type(within(dialog).getByLabelText('Kota'), 'Depok');
    await userEvent.selectOptions(within(dialog).getByLabelText(/Zona waktu/), 'Asia/Makassar');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Buat perumahan' }));

    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('platform_create_estate', {
        p_slug: 'asri-1',
        p_name: 'Perumahan Asri 1',
        p_city: 'Depok',
        p_timezone: 'Asia/Makassar',
      }),
    );
    expect(await screen.findByText('Perumahan Asri 1 berhasil dibuat')).toBeInTheDocument();
    const invite = screen.getByRole('button', { name: 'Undang admin pertama sekarang' });
    await waitFor(() => expect(invite).toHaveFocus());

    await userEvent.click(invite);
    const inviteDialog = await screen.findByRole('dialog');
    expect(within(inviteDialog).getByText('Undang Admin Sistem pertama')).toBeInTheDocument();
    expect(
      within(inviteDialog).getByText(/Perumahan Asri 1 belum punya Admin Sistem/),
    ).toBeInTheDocument();
  });

  it('shows a taken slug on the slug field', async () => {
    const dialog = await openCreate();
    rpc.mockImplementation(async (name: string) =>
      name === 'platform_create_estate'
        ? { data: null, error: { code: '23505', message: 'platform.slug_taken' } }
        : { data: listRows, error: null },
    );
    await userEvent.type(within(dialog).getByLabelText(/Slug \(alamat\)/), 'kir2');
    await userEvent.type(within(dialog).getByLabelText(/Nama perumahan/), 'Perumahan Lain');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Buat perumahan' }));
    expect(
      await within(dialog).findByText('Slug sudah dipakai perumahan lain. Pilih slug lain.'),
    ).toBeInTheDocument();
  });
});

describe('invite first admin dialog', () => {
  async function openInvite() {
    renderPage();
    await userEvent.click(
      await screen.findByRole('button', { name: 'Undang admin pertama untuk Perumahan KIR 2' }),
    );
    return screen.findByRole('dialog');
  }

  it('shows the address where the admin will sign in and validates the fields', async () => {
    const dialog = await openInvite();
    expect(within(dialog).getByText(/kir2\.localhost.*\/masuk/)).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('button', { name: 'Kirim undangan' }));
    expect(within(dialog).getByLabelText(/Email/)).toHaveFocus();
    expect(within(dialog).getByText('Masukkan email yang valid.')).toBeInTheDocument();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('calls platform-invite-admin with the estate id, email and name, then confirms', async () => {
    invoke.mockResolvedValue({ data: { user_id: 'user-9', invited: true }, error: null });
    const dialog = await openInvite();
    await userEvent.type(within(dialog).getByLabelText(/Email/), ' Budi@Example.com ');
    await userEvent.type(within(dialog).getByLabelText(/Nama lengkap/), 'Budi Santoso');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Kirim undangan' }));

    await waitFor(() =>
      expect(invoke).toHaveBeenCalledWith('platform-invite-admin', {
        body: { estate_id: KIR2_ID, email: 'Budi@Example.com', full_name: 'Budi Santoso' },
      }),
    );
    const message = await within(dialog).findByText(/Undangan dikirim ke budi@example.com/);
    expect(message).toHaveAttribute('role', 'status');
    expect(within(dialog).getByRole('link', { name: /\/masuk$/ })).toHaveAttribute(
      'href',
      expect.stringMatching(/^https?:\/\/kir2\.localhost(:\d+)?\/masuk$/),
    );
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: 'Selesai' })).toHaveFocus(),
    );
  });

  it('says so when an existing account was appointed without a new email', async () => {
    invoke.mockResolvedValue({ data: { user_id: 'user-9', invited: false }, error: null });
    const dialog = await openInvite();
    await userEvent.type(within(dialog).getByLabelText(/Email/), 'budi@example.com');
    await userEvent.type(within(dialog).getByLabelText(/Nama lengkap/), 'Budi Santoso');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Kirim undangan' }));
    expect(
      await within(dialog).findByText(/sudah ada, jadi langsung dijadikan Admin Sistem/),
    ).toBeInTheDocument();
  });

  it.each([
    ['platform.estate_has_admin', /sudah punya Admin Sistem/],
    ['platform.email_exists', /sudah terdaftar atau terikat ke perumahan lain/],
    ['platform.admin_cannot_be_estate_admin', /admin platform tidak boleh menjadi Admin Sistem/],
    ['auth.mfa_required', /belum memakai verifikasi dua langkah/],
    ['platform.invite_failed', /Undangan gagal dikirim/],
  ])('maps the function error %s to Indonesian', async (code, expected) => {
    const response = new Response(JSON.stringify({ error: code }), { status: 409 });
    invoke.mockResolvedValue({ data: null, error: new FunctionsHttpError(response) });
    const dialog = await openInvite();
    await userEvent.type(within(dialog).getByLabelText(/Email/), 'budi@example.com');
    await userEvent.type(within(dialog).getByLabelText(/Nama lengkap/), 'Budi Santoso');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Kirim undangan' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(expected);
  });

  it("shows each estate's homes against its plan and saves a new plan", async () => {
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByText('120 / 200 rumah')).toBeInTheDocument();
    expect(screen.getByText('Tanpa batas')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Atur paket rumah Perumahan KIR 2' }));
    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(within(dialog).getByRole('combobox'), '300');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan paket' }));

    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('platform_set_estate_plan', {
        p_estate_id: KIR2_ID,
        p_max_homes: 300,
      }),
    );
  });

  it('explains when the plan is smaller than the homes that exist', async () => {
    const user = userEvent.setup();
    rpc.mockImplementation(async (name: string) => {
      if (name === 'platform_list_estates') return { data: estateRows, error: null };
      if (name === 'platform_set_estate_plan')
        return { data: null, error: { message: 'platform.plan_below_units', code: 'P0001' } };
      return { data: null, error: null };
    });
    renderPage();
    await user.click(
      await screen.findByRole('button', { name: 'Atur paket rumah Perumahan KIR 2' }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(within(dialog).getByRole('combobox'), '100');
    await user.click(within(dialog).getByRole('button', { name: 'Simpan paket' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Paket lebih kecil dari jumlah rumah',
    );
  });
});
