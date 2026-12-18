import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BusinessDetails } from './BusinessDetails';
import * as queries from './queries';

vi.mock('./api', () => ({ getBusinessPhotoUrl: vi.fn(async () => 'blob:photo') }));
vi.mock('./queries', () => ({
  useBusinessScope: () => ({ estateId: 'e-1', ownerId: 'u-1', queryKey: ['umkm'] }),
  useBusinessProducts: vi.fn(),
  useBusinessUnits: vi.fn(),
}));
vi.mock('@tanstack/react-query', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-query')>()),
  useQuery: () => ({ data: undefined }),
}));

const business = {
  id: 'b-1',
  name: 'Kue Sari',
  category: 'snacks_cakes',
  description: null,
  logo_path: null,
  photo_paths: [],
  whatsapp: '6281200000001',
  instagram: null,
  open_hours: null,
  delivers: false,
} as never;

const product = (over: Record<string, unknown>) => ({
  id: 'p-1',
  name: 'Bolu pandan',
  description: 'Bolu pandan 20 cm, tanpa pengawet.',
  price: 45000,
  price_is_starting: false,
  photo_path: null,
  is_available: true,
  ...over,
});

function mockData(products: unknown[], units: unknown[] = [{ id: 'unit-1', label: 'C-12' }]) {
  vi.mocked(queries.useBusinessProducts).mockReturnValue({
    isPending: false,
    isError: false,
    data: products,
  } as never);
  vi.mocked(queries.useBusinessUnits).mockReturnValue({ data: units } as never);
}

describe('BusinessDetails product lines', () => {
  beforeEach(() => vi.clearAllMocks());

  it('lists every product as its own line with description, price and availability', () => {
    mockData([
      product({}),
      product({
        id: 'p-2',
        name: 'Brownies',
        description: null,
        price: 30000,
        price_is_starting: true,
        is_available: false,
      }),
    ]);
    render(<BusinessDetails business={business} />);
    const lines = screen.getAllByRole('listitem');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toHaveTextContent('Bolu pandan');
    expect(lines[0]).toHaveTextContent('Bolu pandan 20 cm, tanpa pengawet.');
    expect(lines[0]).toHaveTextContent(/45\.000/);
    expect(lines[0]).toHaveTextContent('Tersedia');
    expect(lines[1]).toHaveTextContent(/Mulai dari.*30\.000/);
    expect(lines[1]).toHaveTextContent('Tidak tersedia');
  });

  it('offers a WhatsApp order link per available product to a resident of the directory', () => {
    mockData([product({}), product({ id: 'p-2', name: 'Brownies', is_available: false })]);
    render(<BusinessDetails business={business} orderable />);
    const link = screen.getByRole('link', { name: 'Pesan Bolu pandan via WhatsApp' });
    const href = new URL(link.getAttribute('href') ?? '');
    expect(href.origin + href.pathname).toBe('https://wa.me/6281200000001');
    const text = href.searchParams.get('text') ?? '';
    expect(text).toContain('C-12');
    expect(text).toContain('Bolu pandan');
    expect(text).toContain('Kue Sari');
    expect(screen.queryByRole('link', { name: /Pesan Brownies/ })).not.toBeInTheDocument();
  });

  it('shows no order link when the viewer is only moderating the listing', () => {
    mockData([product({})]);
    render(<BusinessDetails business={business} />);
    expect(screen.queryByRole('link', { name: /Pesan/ })).not.toBeInTheDocument();
  });

  it('shows no order link when the viewer has no house to order from', () => {
    mockData([product({})], []);
    render(<BusinessDetails business={business} orderable />);
    expect(screen.queryByRole('link', { name: /Pesan/ })).not.toBeInTheDocument();
  });
});
