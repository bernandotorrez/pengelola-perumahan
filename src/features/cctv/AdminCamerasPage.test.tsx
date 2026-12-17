import '@/app/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from './api';
import { AdminCamerasPage } from './AdminCamerasPage';

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    session: { user: { id: 'u-1' } },
    claims: { estate_id: 'est-1', roles: ['sekretaris'], aal: 'aal2', claims_version: 1 },
  }),
}));
vi.mock('@/components/layout/PageHeader', () => ({
  PageHeader: ({ title, actions }: { title: string; actions?: React.ReactNode }) => <header><h1>{title}</h1>{actions}</header>,
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('./api', () => ({
  listManagedCameras: vi.fn(),
  listCameraBlocks: vi.fn(async () => []),
  saveCamera: vi.fn(),
  deleteCamera: vi.fn(),
}));

const base = {
  location_text: null, block_id: null, visibility: 'public', device_serial: null, channel_no: null, app_link: null,
  web_link: null, sort_order: 0, is_active: true, stream_mode: null, stream_host: null, stream_port: null,
  stream_path: null, stream_gateway: null, stream_name: null,
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <AdminCamerasPage />
    </QueryClientProvider>,
  );
}

describe('AdminCamerasPage live check', () => {
  beforeEach(() => {
    vi.mocked(api.listManagedCameras).mockResolvedValue([
      { ...base, id: 'c-1', name: 'Siaran HLS', stream_mode: 'hls', stream_host: 'pub2.hk-opt.com', stream_path: '/a.m3u8' },
      { ...base, id: 'c-2', name: 'Pos Tanpa Tayangan' },
    ] as never);
  });

  it('offers a live check only for cameras that have a live address, and says so for the rest', async () => {
    renderPage();
    const row = (await screen.findByText('Siaran HLS')).closest('tr') as HTMLElement;
    expect(within(row).getByRole('button', { name: 'Uji tayangan Siaran HLS' })).toBeInTheDocument();
    const other = screen.getByText('Pos Tanpa Tayangan').closest('tr') as HTMLElement;
    expect(within(other).queryByRole('button', { name: /Uji tayangan/ })).not.toBeInTheDocument();
    expect(within(other).getByText('Belum diatur')).toBeInTheDocument();
  });

  it('opens the live view with a status line that starts as loading', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Uji tayangan Siaran HLS' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByTitle('Tayangan langsung Siaran HLS')).toHaveAttribute(
      'src',
      '/player.html?src=' + encodeURIComponent('https://pub2.hk-opt.com/a.m3u8'),
    );
    expect(within(dialog).getByRole('status')).toHaveTextContent('Memuat siaran');
  });
});
