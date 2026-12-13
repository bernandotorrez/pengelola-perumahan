import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TenantProvider } from '@/features/tenant/TenantProvider';
import * as tenantApi from '@/features/tenant/api';
import { AuthLayout } from './AuthLayout';

vi.mock('@/features/tenant/api', () => ({
  getEstatePublic: vi.fn(),
  getMyEstateSlug: vi.fn(),
  getIsPlatformAdmin: vi.fn(),
}));

function renderLayout(slug: string | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <TenantProvider slug={slug}>
        <AuthLayout>
          <p>formulir</p>
        </AuthLayout>
      </TenantProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.mocked(tenantApi.getEstatePublic).mockReset();
});

describe('AuthLayout branding', () => {
  it('keeps the original subtitle when there is no tenant', () => {
    renderLayout(null);
    expect(screen.getByText('Perumahan KIR 2')).toBeInTheDocument();
    expect(screen.queryByText(/SatuPagar · /)).not.toBeInTheDocument();
    expect(document.querySelector('main#main')).not.toBeNull();
  });

  it('shows the estate name instead of the hard-coded subtitle', async () => {
    vi.mocked(tenantApi.getEstatePublic).mockResolvedValue({
      slug: 'demo',
      name: 'Perumahan Demo',
      city: null,
      isActive: true,
    });
    renderLayout('demo');
    expect(await screen.findByText('SatuPagar · Perumahan Demo')).toBeInTheDocument();
    expect(screen.queryByText('Perumahan KIR 2')).not.toBeInTheDocument();
  });
});
