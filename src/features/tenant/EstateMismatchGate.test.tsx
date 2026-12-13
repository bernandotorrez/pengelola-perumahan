import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EstateMismatchGate } from './EstateMismatchGate';
import { TenantProvider } from './TenantProvider';
import * as api from './api';

const signOut = vi.fn(async () => undefined);
let signedIn = true;

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ session: signedIn ? { user: { id: 'user-1' } } : null, signOut }),
}));

vi.mock('./api', () => ({
  getEstatePublic: vi.fn(),
  getMyEstateSlug: vi.fn(),
  getIsPlatformAdmin: vi.fn(),
}));

const getEstatePublic = vi.mocked(api.getEstatePublic);
const getMyEstateSlug = vi.mocked(api.getMyEstateSlug);
const getIsPlatformAdmin = vi.mocked(api.getIsPlatformAdmin);

const BASE = 'satupagar.web.id';
const at = (hostname: string, pathname = '/', port = '', protocol = 'https:') => ({
  protocol,
  hostname,
  port,
  pathname,
});

function renderGate(tenantSlug: string | null, location: ReturnType<typeof at>, children?: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <TenantProvider slug={tenantSlug}>
        <EstateMismatchGate location={location} baseDomain={BASE}>
          {children ?? <p>isi halaman</p>}
        </EstateMismatchGate>
      </TenantProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  signedIn = true;
  signOut.mockClear();
  getEstatePublic.mockReset();
  getMyEstateSlug.mockReset();
  getIsPlatformAdmin.mockReset();
  getEstatePublic.mockImplementation(async (slug) => ({
    slug,
    name: slug === 'kir2' ? 'Perumahan KIR 2' : 'Perumahan Demo',
    city: null,
    isActive: true,
  }));
  getIsPlatformAdmin.mockResolvedValue(false);
});

describe('EstateMismatchGate', () => {
  it('replaces the page when the account belongs to another estate, showing only its own slug', async () => {
    getMyEstateSlug.mockResolvedValue('demo');
    renderGate('kir2', at(`kir2.${BASE}`, '/tagihan'));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Akun ini terdaftar di Perumahan demo' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('isi halaman')).not.toBeInTheDocument();
    expect(document.querySelector('main#main')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Buka alamat perumahan saya' })).toHaveAttribute(
      'href',
      'https://demo.satupagar.web.id/tagihan',
    );
    // No other estate's name leaks into the notice.
    expect(screen.queryByText(/KIR 2/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Perumahan Demo/)).not.toBeInTheDocument();
  });

  it('signs the user out from the notice', async () => {
    getMyEstateSlug.mockResolvedValue('demo');
    renderGate('kir2', at(`kir2.${BASE}`));
    await userEvent.click(await screen.findByRole('button', { name: 'Keluar' }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('keeps the port and scheme of the current address (dev subdomains)', async () => {
    getMyEstateSlug.mockResolvedValue('demo');
    renderGate('kir2', at('kir2.localhost', '/', '4173', 'http:'));
    expect(await screen.findByRole('link', { name: 'Buka alamat perumahan saya' })).toHaveAttribute(
      'href',
      'http://demo.localhost:4173/',
    );
  });

  it('renders the page when the account belongs to this estate', async () => {
    getMyEstateSlug.mockResolvedValue('kir2');
    renderGate('kir2', at(`kir2.${BASE}`));
    await waitFor(() => expect(getMyEstateSlug).toHaveBeenCalled());
    expect(screen.getByText('isi halaman')).toBeInTheDocument();
    expect(getIsPlatformAdmin).not.toHaveBeenCalled();
  });

  it('renders the page for an account without an estate yet', async () => {
    getMyEstateSlug.mockResolvedValue(null);
    renderGate('kir2', at(`kir2.${BASE}`));
    await waitFor(() => expect(getMyEstateSlug).toHaveBeenCalled());
    expect(screen.getByText('isi halaman')).toBeInTheDocument();
  });

  it('never blocks a platform admin', async () => {
    getMyEstateSlug.mockResolvedValue('demo');
    getIsPlatformAdmin.mockResolvedValue(true);
    renderGate('kir2', at(`kir2.${BASE}`));
    await waitFor(() => expect(getIsPlatformAdmin).toHaveBeenCalled());
    expect(screen.getByText('isi halaman')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
  });

  it('points an account with an estate to its subdomain when it opens the platform host on a real domain', async () => {
    getMyEstateSlug.mockResolvedValue('kir2');
    renderGate(null, at(BASE, '/'));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Akun ini terdaftar di Perumahan kir2' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Buka alamat perumahan saya' })).toHaveAttribute(
      'href',
      'https://kir2.satupagar.web.id/',
    );
  });

  it('leaves a platform admin on the platform host alone', async () => {
    getMyEstateSlug.mockResolvedValue(null);
    renderGate(null, at(`www.${BASE}`, '/platform'));
    await waitFor(() => expect(getMyEstateSlug).toHaveBeenCalled());
    expect(screen.getByText('isi halaman')).toBeInTheDocument();
  });

  it('does nothing on localhost and IP hosts without a tenant', async () => {
    getMyEstateSlug.mockResolvedValue('kir2');
    renderGate(null, at('127.0.0.1', '/', '4173', 'http:'));
    expect(screen.getByText('isi halaman')).toBeInTheDocument();
    await Promise.resolve();
    expect(getMyEstateSlug).not.toHaveBeenCalled();
  });

  it('does nothing when signed out', async () => {
    signedIn = false;
    renderGate('kir2', at(`kir2.${BASE}`));
    await Promise.resolve();
    expect(screen.getByText('isi halaman')).toBeInTheDocument();
    expect(getMyEstateSlug).not.toHaveBeenCalled();
  });
});
