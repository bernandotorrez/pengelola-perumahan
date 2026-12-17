import '@/app/i18n';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from './api';
import { CameraDirectoryPage } from './CameraDirectoryPage';
import { PREVIEW_MAX_MS } from './LiveView';
import { resetSlots } from './liveSlots';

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

// jsdom has no IntersectionObserver; this one lets a test say which tiles are on screen.
const observed = new Map<Element, (visible: boolean) => void>();
class FakeObserver {
  private elements: Element[] = [];
  constructor(private callback: IntersectionObserverCallback) {}
  observe(element: Element) {
    this.elements.push(element);
    observed.set(element, (visible) =>
      this.callback([{ isIntersecting: visible, target: element } as IntersectionObserverEntry], this as never));
  }
  disconnect() {
    for (const element of this.elements) observed.delete(element);
    this.elements = [];
  }
  unobserve() {}
  takeRecords() { return []; }
}
function scrollIntoView(name: string, visible = true) {
  const tile = document.querySelector(`[data-live-preview="${name}"]`);
  if (!tile) throw new Error('tile not found');
  act(() => observed.get(tile)?.(visible));
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <CameraDirectoryPage />
    </QueryClientProvider>,
  );
}

const embedCam = (n: number) => ({
  ...base, id: `c-${n}`, name: `Kamera ${n}`, stream_mode: 'embed', stream_host: `cctv${n}.contoh.id`, stream_path: '/embed.html',
});

describe('CameraDirectoryPage live view', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    observed.clear();
    resetSlots();
    vi.stubGlobal('IntersectionObserver', FakeObserver);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('has no Hik-Connect guide any more', async () => {
    vi.mocked(api.listCameras).mockResolvedValue([{ ...base, id: 'c-0', name: 'Pos Tanpa Tayangan' }] as never);
    renderPage();
    await screen.findByText('Pos Tanpa Tayangan');
    expect(screen.queryByText(/Panduan menggunakan Hik-Connect/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Google Play' })).not.toBeInTheDocument();
  });

  it('shows no preview or enlarge button for a camera without a live address', async () => {
    vi.mocked(api.listCameras).mockResolvedValue([{ ...base, id: 'c-0', name: 'Pos Tanpa Tayangan' }] as never);
    renderPage();
    await screen.findByText('Pos Tanpa Tayangan');
    expect(screen.queryByRole('button', { name: /Putar tayangan/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Perbesar/ })).not.toBeInTheDocument();
  });

  it('plays a playlist that was saved as an embedded page through the player, not in a frame of its own', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listCameras).mockResolvedValue([
      { ...base, id: 'c-5', name: 'Terlanjur Embed', stream_mode: 'embed', stream_host: 'pub2.hk-opt.com', stream_path: '/LiveApp/streams/8069.m3u8' },
    ] as never);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Perbesar Terlanjur Embed' }));
    const dialog = await screen.findByRole('dialog');
    const frame = within(dialog).getByTitle('Tayangan langsung Terlanjur Embed');
    expect(frame).toHaveAttribute('src', '/player.html?src=' + encodeURIComponent('https://pub2.hk-opt.com/LiveApp/streams/8069.m3u8'));
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
    expect(within(dialog).queryByRole('link', { name: 'Buka di tab baru' })).not.toBeInTheDocument();
  });

  it('loads nothing until a preview scrolls into view', async () => {
    vi.mocked(api.listCameras).mockResolvedValue([embedCam(1)] as never);
    renderPage();
    await screen.findByRole('button', { name: 'Putar tayangan Kamera 1' });
    expect(document.querySelector('iframe')).toBeNull();
    scrollIntoView('Kamera 1');
    expect(document.querySelector('iframe')).toHaveAttribute('src', 'https://cctv1.contoh.id/embed.html');
  });

  it('stops the preview when it scrolls away', async () => {
    vi.mocked(api.listCameras).mockResolvedValue([embedCam(1)] as never);
    renderPage();
    await screen.findByRole('button', { name: 'Putar tayangan Kamera 1' });
    scrollIntoView('Kamera 1');
    expect(document.querySelector('iframe')).not.toBeNull();
    scrollIntoView('Kamera 1', false);
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('plays only two previews at once and lets a tap start another', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listCameras).mockResolvedValue([embedCam(1), embedCam(2), embedCam(3)] as never);
    renderPage();
    await screen.findByRole('button', { name: 'Putar tayangan Kamera 3' });
    scrollIntoView('Kamera 1');
    scrollIntoView('Kamera 2');
    scrollIntoView('Kamera 3');
    expect(document.querySelectorAll('iframe')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Putar tayangan Kamera 3' }));
    expect(document.querySelectorAll('iframe')).toHaveLength(3);
  });

  it('stops a preview after a few minutes and offers to play again', async () => {
    vi.mocked(api.listCameras).mockResolvedValue([embedCam(1)] as never);
    renderPage();
    await screen.findByRole('button', { name: 'Putar tayangan Kamera 1' });
    vi.useFakeTimers();
    scrollIntoView('Kamera 1');
    expect(document.querySelector('iframe')).not.toBeNull();
    act(() => { vi.advanceTimersByTime(PREVIEW_MAX_MS + 1000); });
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByText('Pratinjau dihentikan untuk menghemat data.')).toBeInTheDocument();
  });

  it('opens a bigger view of an embedded page, with a link to a new tab', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listCameras).mockResolvedValue([embedCam(1)] as never);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Perbesar Kamera 1' }));
    const dialog = await screen.findByRole('dialog');
    const frame = within(dialog).getByTitle('Tayangan langsung Kamera 1');
    expect(frame).toHaveAttribute('src', 'https://cctv1.contoh.id/embed.html');
    expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(frame.getAttribute('sandbox')).not.toContain('allow-top-navigation');
    expect(within(dialog).getByRole('link', { name: 'Buka di tab baru' })).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('opens a gateway stream on the player page of its gateway', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listCameras).mockResolvedValue([
      { ...base, id: 'c-3', name: 'Gerbang Gateway', stream_mode: 'gateway', stream_host: 'gw.contoh.id', stream_port: 1984, stream_gateway: 'go2rtc', stream_name: 'gerbang_utama' },
    ] as never);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Perbesar Gerbang Gateway' }));
    const frame = within(await screen.findByRole('dialog')).getByTitle('Tayangan langsung Gerbang Gateway');
    expect(frame).toHaveAttribute('src', 'https://gw.contoh.id:1984/stream.html?src=gerbang_utama');
  });

  it('plays an HLS stream in the app\'s own player, in an opaque origin, with no new-tab link', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listCameras).mockResolvedValue([
      { ...base, id: 'c-4', name: 'Siaran HLS', stream_mode: 'hls', stream_host: 'pub2.hk-opt.com', stream_path: '/LiveApp/streams/8069.m3u8' },
    ] as never);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Perbesar Siaran HLS' }));
    const dialog = await screen.findByRole('dialog');
    const frame = within(dialog).getByTitle('Tayangan langsung Siaran HLS');
    expect(frame).toHaveAttribute('src', '/player.html?src=' + encodeURIComponent('https://pub2.hk-opt.com/LiveApp/streams/8069.m3u8'));
    expect(frame).toHaveAttribute('sandbox', 'allow-scripts');
    expect(within(dialog).queryByRole('link', { name: 'Buka di tab baru' })).not.toBeInTheDocument();
  });
});
