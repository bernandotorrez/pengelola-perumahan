import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import '@/app/i18n';
import type { AppClaims } from '@/features/auth/types';
import { makeClaims } from '@/test/factories';
import { getDashboardAccess } from './adminDashboardModel';
import { AdminSystemSection } from './AdminSystemSection';

const mocks = vi.hoisted(() => ({
  claims: null as unknown as AppClaims,
  getRecentActivity: vi.fn(),
  getRecentSecurityAlerts: vi.fn(),
  getJobHealth: vi.fn(),
  getAccountSummary: vi.fn(),
}));

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ session: { user: { id: 'user-1' } }, claims: mocks.claims }),
}));
vi.mock('./adminSystemApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./adminSystemApi')>()),
  getRecentActivity: mocks.getRecentActivity,
  getRecentSecurityAlerts: mocks.getRecentSecurityAlerts,
  getJobHealth: mocks.getJobHealth,
  getAccountSummary: mocks.getAccountSummary,
}));
vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return {
    ...actual,
    Link: ({ children, to, ...rest }: { children: React.ReactNode; to: string }) => (
      <a href={to} {...rest}>
        {children}
      </a>
    ),
  };
});

function renderSection(roles: Parameters<typeof makeClaims>[0] extends infer P ? P : never) {
  mocks.claims = makeClaims(roles);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AdminSystemSection estateId="estate-1" access={getDashboardAccess(mocks.claims)} denies={[]} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mocks.getRecentActivity.mockReset().mockResolvedValue([
    {
      id: 1,
      created_at: '2026-12-13T01:00:00Z',
      actor_id: 'u1',
      actor_name: 'Pak Hendra',
      action: 'update',
      table_name: 'bills',
      record_id: null,
      changed_fields: ['status'],
    },
  ]);
  mocks.getRecentSecurityAlerts.mockReset().mockResolvedValue([
    {
      alert_key: 'k1',
      kind: 'reveal_burst',
      severity: 'high',
      alert_date: '2026-12-12',
      actor_id: 'u2',
      actor_name: 'Bu Ani',
      event_count: 12,
      first_at: '2026-12-12T01:00:00Z',
      last_at: '2026-12-12T02:00:00Z',
    },
  ]);
  mocks.getJobHealth.mockReset().mockResolvedValue({
    failed: 1,
    jobs: [
      { name: 'billing_reminders', status: 'failed', startedAt: '2026-12-13T00:00:00Z' },
      { name: 'security_alerts', status: 'success', startedAt: '2026-12-13T00:00:00Z' },
    ],
  });
  mocks.getAccountSummary.mockReset().mockResolvedValue({ staffAccounts: 7, customRoles: 2 });
});

describe('AdminSystemSection', () => {
  it('gives the system admin the account figures, job health, alerts and recent activity', async () => {
    renderSection({ roles: ['super_admin'] });
    expect(await screen.findByText('Pengingat tagihan')).toBeInTheDocument();
    expect(screen.getByText('Buka NIK/No. KK berulang')).toBeInTheDocument();
    expect(screen.getByText(/Ubah · Tagihan/)).toBeInTheDocument();
    expect(screen.getByText('Akun pengurus aktif').closest('div')).toHaveTextContent('7');
    expect(screen.getByRole('region', { name: 'Kesehatan tugas terjadwal' })).toBeInTheDocument();
    const jobs = within(screen.getByRole('region', { name: 'Kesehatan tugas terjadwal' })).getAllByRole('listitem');
    expect(jobs[0]).toHaveTextContent('Pengingat tagihan');
    expect(jobs[0]).toHaveTextContent('Gagal');
  });

  it('shows only recent activity to the chairman and never queries system data', async () => {
    renderSection({ roles: ['ketua_rw'] });
    expect(await screen.findByText(/Ubah · Tagihan/)).toBeInTheDocument();
    expect(screen.queryByText('Kesehatan tugas terjadwal')).not.toBeInTheDocument();
    expect(mocks.getJobHealth).not.toHaveBeenCalled();
    expect(mocks.getRecentSecurityAlerts).not.toHaveBeenCalled();
    expect(mocks.getAccountSummary).not.toHaveBeenCalled();
  });

  it('offers a retry when a panel fails without hiding the others', async () => {
    mocks.getJobHealth.mockRejectedValueOnce(new Error('boom')).mockResolvedValue({ failed: 0, jobs: [] });
    renderSection({ roles: ['super_admin'] });
    expect(await screen.findByText('Status tugas gagal dimuat.')).toBeInTheDocument();
    expect(await screen.findByText('Buka NIK/No. KK berulang')).toBeInTheDocument();
  });
});
