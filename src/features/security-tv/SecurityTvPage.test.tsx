import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '@/app/i18n';
import { makeClaims } from '@/test/factories';
import { SecurityTvPage } from './SecurityTvPage';

const mocks = vi.hoisted(() => ({
  theme: 'light' as 'light' | 'dark' | 'system',
  setTheme: vi.fn(),
  incidents: { data: [] as unknown[], isError: false },
  listInsideVisitors: vi.fn(),
  play: vi.fn(),
  pause: vi.fn(),
}));

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    session: { user: { id: 'guard-1' } },
    claims: makeClaims({ roles: ['security'] }),
  }),
}));
vi.mock('@/features/settings/appearance/useAppearance', () => ({
  useAppearance: () => ({ theme: mocks.theme, setTheme: mocks.setTheme }),
}));
vi.mock('@/features/tenant/TenantProvider', () => ({ useTenantName: () => 'Perumahan KIR 2' }));
vi.mock('@/features/panic-response/usePanicResponse', () => ({
  useOpenPanicIncidents: () => mocks.incidents,
  usePanicRealtime: () => undefined,
}));
vi.mock('@/features/visitors/useVisitorLogsRealtime', () => ({
  useVisitorLogsRealtime: () => undefined,
}));
vi.mock('@/features/visitors/visitorGateApi', () => ({
  listInsideVisitors: mocks.listInsideVisitors,
}));

const incident = {
  id: 'panic-1',
  status: 'active',
  type: 'fire',
  unit_label: 'C-12',
  rt_number: 1,
  block_code: 'C',
  triggered_at: new Date().toISOString(),
  acknowledged_by_name: null,
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SecurityTvPage />
    </QueryClientProvider>,
  );
}

describe('security post TV page', () => {
  beforeEach(() => {
    mocks.theme = 'light';
    mocks.setTheme.mockReset();
    mocks.incidents = { data: [], isError: false };
    mocks.listInsideVisitors.mockResolvedValue([]);
    mocks.play.mockReset().mockResolvedValue(undefined);
    mocks.pause.mockReset();
    vi.stubGlobal(
      'Audio',
      class {
        loop = false;
        currentTime = 0;
        play = mocks.play;
        pause = mocks.pause;
      },
    );
  });

  it('shows a calm screen with the visitors inside when nothing is wrong', async () => {
    mocks.listInsideVisitors.mockResolvedValue([
      {
        id: 'v1',
        visitor_name: 'Pak Budi',
        unit_label: 'A-1',
        check_in_at: new Date().toISOString(),
        overdue: true,
      },
    ]);
    renderPage();
    expect(await screen.findByText('Pak Budi')).toBeVisible();
    expect(screen.getByText('Tidak ada insiden darurat aktif')).toBeVisible();
    expect(screen.getByText('1 di dalam')).toBeVisible();
    expect(screen.getByText('1 melewati batas waktu')).toBeVisible();
    expect(mocks.play).not.toHaveBeenCalled();
  });

  it('shows the emergency with its unit and rings once sound is enabled', async () => {
    mocks.incidents = { data: [incident], isError: false };
    renderPage();
    expect(screen.getByText('C-12 · RT 01')).toBeVisible();
    expect(screen.getByText('BELUM DITANGGAPI')).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('Suara belum aktif');

    await userEvent.click(screen.getByRole('button', { name: 'Aktifkan suara alarm' }));
    expect(await screen.findByText('Suara alarm aktif')).toBeVisible();
    // one play inside the click to unlock audio, one more because an emergency is waiting
    expect(mocks.play.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it('stops the sound once security has taken the emergency', async () => {
    mocks.incidents = { data: [incident], isError: false };
    const view = renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Aktifkan suara alarm' }));
    await screen.findByText('Suara alarm aktif');

    mocks.pause.mockClear();
    mocks.incidents = {
      data: [{ ...incident, status: 'acknowledged', acknowledged_by_name: 'Pak Joko' }],
      isError: false,
    };
    await act(async () => {
      view.rerender(
        <QueryClientProvider client={new QueryClient()}>
          <SecurityTvPage />
        </QueryClientProvider>,
      );
    });
    expect(screen.getByText('Ditangani oleh Pak Joko')).toBeVisible();
    expect(mocks.pause).toHaveBeenCalled();
  });

  it('warns when the data feed is down', () => {
    mocks.incidents = { data: [], isError: true };
    renderPage();
    expect(screen.getByRole('alert')).toHaveTextContent('Koneksi terputus');
  });

  it('asks for sound permission on load and unlocks audio from that click', async () => {
    renderPage();
    const dialog = screen.getByRole('dialog', { name: 'Izinkan suara alarm?' });
    expect(dialog).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: 'Izinkan suara dan layar penuh' }));
    expect(await screen.findByText('Suara alarm aktif')).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mocks.play).toHaveBeenCalledTimes(1);
  });

  it('asks again on every fresh load and cannot be skipped', async () => {
    const first = renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Izinkan suara dan layar penuh' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    first.unmount();

    // a refresh mounts the page again: the prompt is back, with no way around it
    renderPage();
    expect(screen.getByRole('dialog', { name: 'Izinkan suara alarm?' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Izinkan suara dan layar penuh' })).toHaveFocus();
    expect(screen.queryByRole('button', { name: 'Nanti saja' })).not.toBeInTheDocument();
  });

  it('plays a short test sound on request', async () => {
    renderPage();
    await userEvent.click(screen.getByRole('button', { name: 'Izinkan suara dan layar penuh' }));
    mocks.play.mockClear();
    await userEvent.click(await screen.findByRole('button', { name: 'Tes suara' }));
    expect(mocks.play).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Memutar tes suara…' })).toBeDisabled();
  });

  it('keeps the screen on the light theme even if a dark one was saved in this browser', () => {
    mocks.theme = 'dark';
    renderPage();
    expect(mocks.setTheme).toHaveBeenCalledWith('light');
  });

  it('leaves the theme alone when it is already light', () => {
    renderPage();
    expect(mocks.setTheme).not.toHaveBeenCalled();
  });
});
