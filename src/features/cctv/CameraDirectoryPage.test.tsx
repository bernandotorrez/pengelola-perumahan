import '@/app/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from './api';
import { CameraDirectoryPage } from './CameraDirectoryPage';

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ session: { user: { id: 'u-1' } }, claims: { estate_id: 'est-1', claims_version: 1, aal: 'aal1' } }),
}));
vi.mock('@/components/layout/PageHeader', () => ({ PageHeader: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock('./api', () => ({ listCameras: vi.fn() }));

const base = {
  location_text: 'Gerbang', visibility: 'public', channel_no: null, app_link: null, web_link: null,
  block_code: null, stream_mode: null, stream_host: null, stream_port: null, stream_path: null,
  stream_gateway: null, stream_name: null,
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CameraDirectoryPage />
    </QueryClientProvider>,
  );
}

describe('CameraDirectoryPage live view', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.listCameras).mockResolvedValue([
      { ...base, id: 'c-1', name: 'Bundaran Uji', stream_mode: 'embed', stream_host: 'cctv.contoh.id', stream_port: 443, stream_path: '/embed/uji.html' },
      { ...base, id: 'c-3', name: 'Gerbang Gateway', stream_mode: 'gateway', stream_host: 'gw.contoh.id', stream_port: 1984, stream_gateway: 'go2rtc', stream_name: 'gerbang_utama' },
      { ...base, id: 'c-2', name: 'Pos Tanpa Tayangan' },
    ] as never);
  });

  it('offers Lihat langsung only for cameras that have a live address', async () => {
    renderPage();
    expect(await screen.findByRole('button', { name: 'Lihat langsung Bundaran Uji' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lihat langsung Pos Tanpa Tayangan' })).not.toBeInTheDocument();
  });

  it('opens a gateway stream on the player page of its gateway', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Lihat langsung Gerbang Gateway' }));
    const frame = within(await screen.findByRole('dialog')).getByTitle('Tayangan langsung Gerbang Gateway');
    expect(frame).toHaveAttribute('src', 'https://gw.contoh.id:1984/stream.html?src=gerbang_utama');
  });

  it('loads nothing from outside until the dialog is opened', async () => {
    renderPage();
    await screen.findByRole('button', { name: 'Lihat langsung Bundaran Uji' });
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('opens the address in a sandboxed frame with no referrer and a link to a new tab', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Lihat langsung Bundaran Uji' }));
    const dialog = await screen.findByRole('dialog');
    const frame = within(dialog).getByTitle('Tayangan langsung Bundaran Uji');
    expect(frame).toHaveAttribute('src', 'https://cctv.contoh.id/embed/uji.html');
    expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer');
    const sandbox = frame.getAttribute('sandbox') ?? '';
    expect(sandbox).toContain('allow-scripts');
    expect(sandbox).not.toContain('allow-top-navigation');
    const link = within(dialog).getByRole('link', { name: 'Buka di tab baru' });
    expect(link).toHaveAttribute('href', 'https://cctv.contoh.id/embed/uji.html');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });
});
