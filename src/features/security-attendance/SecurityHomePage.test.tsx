import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SecurityHomePage } from './SecurityHomePage';

const auth = vi.hoisted(() => ({ roles: ['security'] as string[] }));

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return {
    ...actual,
    Link: ({ children, to, search, ...rest }: { children: React.ReactNode; to: string; search?: Record<string, string> }) => (
      <a href={search ? `${to}?${new URLSearchParams(search).toString()}` : to} {...rest}>
        {children}
      </a>
    ),
  };
});
vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: { estate_id: 'est-1', roles: auth.roles }, session: { user: { id: 'u-1' } } }),
}));
vi.mock('@/features/panic-response/SecurityPanicPanel', () => ({ SecurityPanicPanel: () => <section aria-label="Darurat" /> }));
vi.mock('./api', () => ({
  listAttendanceShifts: vi.fn(async () => []),
  readAttendancePosition: vi.fn(),
  recordAttendance: vi.fn(),
  uploadAttendancePhoto: vi.fn(),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <SecurityHomePage />
    </QueryClientProvider>,
  );
}

describe('SecurityHomePage', () => {
  it('puts scanning first and the other jobs of the post in one grid of equal tiles', async () => {
    auth.roles = ['security'];
    renderPage();
    expect(await screen.findByText('Belum ada shift jaga yang terjadwal.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Scan QR Tamu' })).toHaveAttribute('href', '/security/scan');
    expect(screen.getByRole('link', { name: 'Tamu Tanpa QR' })).toHaveAttribute('href', '/security/tamu/baru');
    expect(screen.getByRole('link', { name: 'Kurir / Ojek Online' })).toHaveAttribute('href', '/security/tamu/baru?mode=kurir');
    expect(screen.getByRole('link', { name: 'Tamu di dalam' })).toHaveAttribute('href', '/security/tamu');
    expect(screen.getByRole('link', { name: 'Jadwal Security' })).toHaveAttribute('href', '/security/jadwal');
    expect(screen.getByRole('link', { name: 'Lapor Kerusakan' })).toHaveAttribute('href', '/security/perawatan');
  });

  it('leaves out scanning and walk-ins for the security coordinator', async () => {
    auth.roles = ['koordinator_security'];
    renderPage();
    await screen.findByText('Belum ada shift jaga yang terjadwal.');
    expect(screen.queryByRole('link', { name: 'Scan QR Tamu' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Tamu Tanpa QR' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Tamu di dalam' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Jadwal Security' })).toBeInTheDocument();
  });
});
