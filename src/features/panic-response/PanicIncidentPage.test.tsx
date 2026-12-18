import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { PanicIncidentPage } from './PanicIncidentPage';
import { usePanicIncident } from './usePanicResponse';

vi.mock('@/components/layout/PageHeader', () => ({ PageHeader: () => null }));
vi.mock('./api', () => ({ markPanicSeen: vi.fn(async () => {}), PANIC_MAP_URL_TTL: 300 }));
vi.mock('./usePanicResponse', () => ({
  usePanicIncident: vi.fn(),
  usePanicRealtime: vi.fn(),
  usePanicScope: () => ({ key: ['panic-response'] }),
}));

function renderIncident(lat: number | null, lng: number | null) {
  vi.mocked(usePanicIncident).mockReturnValue({
    data: {
      id: 'incident',
      lat,
      lng,
      type: 'fire',
      status: 'active',
      triggered_at: '2026-12-18T07:00:00Z',
      unit_label: 'C-12',
      block_code: 'C',
      rt_number: 3,
    },
  } as ReturnType<typeof usePanicIncident>);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PanicIncidentPage id="incident" area="security" />
    </QueryClientProvider>,
  );
}

it('shows the GPS map immediately and links to Google Maps without requiring a block plan', () => {
  renderIncident(0, 106.825);
  expect(screen.getByRole('region', { name: 'Peta lokasi GPS kejadian' })).toBeVisible();
  const maps = screen.getByRole('link', { name: 'Buka di Google Maps' });
  expect(maps).toHaveAttribute('href', 'https://www.google.com/maps/search/?api=1&query=0%2C106.825');
  expect(maps).toHaveAttribute('rel', 'noopener noreferrer');
  const directions = screen.getByRole('link', { name: 'Arahkan' });
  expect(directions).toHaveAttribute(
    'href',
    'https://www.google.com/maps/dir/?api=1&destination=0%2C106.825&dir_action=navigate',
  );
});

it('shows the unit as the fallback when coordinates are unavailable', () => {
  renderIncident(null, null);
  expect(screen.queryByRole('region', { name: 'Peta lokasi GPS kejadian' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Buka di Google Maps' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Arahkan' })).toBeNull();
  expect(screen.getByText(/GPS tidak tersedia/)).toBeVisible();
  expect(screen.getByText(/C-12/)).toBeVisible();
});
