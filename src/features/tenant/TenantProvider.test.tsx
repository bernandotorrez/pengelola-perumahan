import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TenantGate } from './TenantGate';
import { TenantProvider, useTenant } from './TenantProvider';
import * as api from './api';

vi.mock('./api', () => ({
  getEstatePublic: vi.fn(),
  getMyEstateSlug: vi.fn(),
  getIsPlatformAdmin: vi.fn(),
}));

const getEstatePublic = vi.mocked(api.getEstatePublic);

function Status() {
  const tenant = useTenant();
  return <p data-testid="status">{`${tenant.status}:${tenant.slug ?? '-'}`}</p>;
}

function renderTenant(slug: string | null, ui = <Status />) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <TenantProvider slug={slug}>{ui}</TenantProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getEstatePublic.mockReset();
});

describe('TenantProvider', () => {
  it('is "none" without a slug and never calls the lookup', () => {
    renderTenant(null);
    expect(screen.getByTestId('status')).toHaveTextContent('none:-');
    expect(getEstatePublic).not.toHaveBeenCalled();
  });

  it('goes from loading to found with the estate name and city', async () => {
    getEstatePublic.mockResolvedValue({ slug: 'kir2', name: 'Perumahan KIR 2', city: 'Bekasi', isActive: true });
    function Details() {
      const tenant = useTenant();
      return (
        <p data-testid="status">
          {tenant.status}
          {tenant.status === 'found' ? `|${tenant.name}|${tenant.city}` : ''}
        </p>
      );
    }
    renderTenant('kir2', <Details />);
    expect(screen.getByTestId('status')).toHaveTextContent('loading');
    await waitFor(() =>
      expect(screen.getByTestId('status')).toHaveTextContent('found|Perumahan KIR 2|Bekasi'),
    );
    expect(getEstatePublic).toHaveBeenCalledWith('kir2');
  });

  it('is not_found when no estate has that slug', async () => {
    getEstatePublic.mockResolvedValue(null);
    renderTenant('nope');
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('not_found:nope'));
  });

  it('is inactive for a switched-off estate', async () => {
    getEstatePublic.mockResolvedValue({ slug: 'demo', name: 'Perumahan Demo', city: null, isActive: false });
    renderTenant('demo');
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('inactive:demo'));
  });

  it('reports a failed lookup as an error, not as "not found"', async () => {
    getEstatePublic.mockRejectedValue(new TypeError('Failed to fetch'));
    renderTenant('kir2');
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('error:kir2'), {
      timeout: 3000,
    });
  });
});

describe('TenantGate', () => {
  const child = <p>isi aplikasi</p>;

  it('does not block rendering without a tenant', () => {
    renderTenant(null, <TenantGate>{child}</TenantGate>);
    expect(screen.getByText('isi aplikasi')).toBeInTheDocument();
  });

  it('renders the app once the estate is found', async () => {
    getEstatePublic.mockResolvedValue({ slug: 'kir2', name: 'Perumahan KIR 2', city: null, isActive: true });
    renderTenant('kir2', <TenantGate>{child}</TenantGate>);
    expect(screen.queryByText('isi aplikasi')).not.toBeInTheDocument();
    expect(await screen.findByText('isi aplikasi')).toBeInTheDocument();
  });

  it('shows an accessible "estate not found" page with a link to the main site', async () => {
    getEstatePublic.mockResolvedValue(null);
    renderTenant('nope', <TenantGate>{child}</TenantGate>);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Perumahan tidak ditemukan' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('isi aplikasi')).not.toBeInTheDocument();
    expect(document.querySelector('main#main')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Langsung ke konten' })).toHaveAttribute('href', '#main');
    const link = screen.getByRole('link', { name: 'Ke situs utama SatuPagar' });
    expect(link.getAttribute('href')).toMatch(/^https?:\/\/[^/]+$/);
    expect(document.title).toBe('Perumahan tidak ditemukan — SatuPagar');
  });

  it('shows the "estate deactivated" page with the estate name', async () => {
    getEstatePublic.mockResolvedValue({ slug: 'demo', name: 'Perumahan Demo', city: null, isActive: false });
    renderTenant('demo', <TenantGate>{child}</TenantGate>);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Perumahan sedang dinonaktifkan' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Layanan untuk Perumahan Demo sementara tidak tersedia/)).toBeInTheDocument();
    expect(document.querySelector('main#main')).not.toBeNull();
    expect(screen.queryByText('isi aplikasi')).not.toBeInTheDocument();
  });

  it('offers a retry when the lookup fails', async () => {
    // One automatic retry happens before the error state, so fail twice.
    getEstatePublic.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    getEstatePublic.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    getEstatePublic.mockResolvedValue({ slug: 'kir2', name: 'Perumahan KIR 2', city: null, isActive: true });
    renderTenant('kir2', <TenantGate>{child}</TenantGate>);
    await screen.findByRole(
      'heading',
      { level: 1, name: 'Data perumahan belum bisa dimuat' },
      { timeout: 3000 },
    );
    await userEvent.click(screen.getByRole('button', { name: 'Coba lagi' }));
    expect(await screen.findByText('isi aplikasi')).toBeInTheDocument();
  });
});
