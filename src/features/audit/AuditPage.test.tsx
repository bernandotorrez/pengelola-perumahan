import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuditPage } from './AuditPage';
import * as api from './api';

const auth = vi.hoisted(() => ({ roles: ['super_admin'] as string[] }));

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({ claims: { estate_id: 'est-1', roles: auth.roles, rt_scopes: [] } }),
}));

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return { ...actual, Link: ({ children, to }: { children: React.ReactNode; to: string }) => <a href={to}>{children}</a> };
});

const entry = (id: number, over: Partial<api.AuditEntry> = {}): api.AuditEntry => ({
  id,
  created_at: `2026-12-12T0${id % 10}:00:00.123456+00:00`,
  actor_id: 'user-1',
  actor_name: 'Pak Hendra Bendahara',
  action: 'update',
  table_name: 'cash_transactions',
  record_id: '11111111-2222-3333-4444-555555555555',
  changed_fields: ['status', 'void_reason'],
  ...over,
});

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  getAuditFilterOptions: vi.fn(async () => ({
    actors: [{ id: 'user-1', name: 'Pak Hendra Bendahara' }],
    tables: ['cash_transactions', 'households'],
    actions: ['insert', 'update', 'rpc:create_document'],
  })),
  listAuditLogs: vi.fn(async () => ({
    rows: [
      entry(2),
      entry(1, {
        action: 'rpc:create_document',
        table_name: 'documents',
        actor_name: null,
        changed_fields: ['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8'],
      }),
    ],
    nextCursor: null,
  })),
  listSecurityAlerts: vi.fn(async () => [
    {
      alert_key: 'reveal_burst:user-2:2026-12-12',
      kind: 'reveal_burst' as const,
      severity: 'high' as const,
      alert_date: '2026-12-12',
      actor_id: 'user-2',
      actor_name: 'Pak Ketua RW',
      event_count: 12,
      first_at: '2026-12-12T01:00:00+00:00',
      last_at: '2026-12-12T02:00:00+00:00',
    },
  ]),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AuditPage />
    </QueryClientProvider>,
  );
}

describe('AuditPage', () => {
  beforeEach(() => {
    auth.roles = ['super_admin'];
    vi.mocked(api.listAuditLogs).mockClear();
    vi.mocked(api.listSecurityAlerts).mockClear();
  });

  it('shows anomaly alerts and the change log with column names only', async () => {
    renderPage();

    const alertRow = (await screen.findByText('Buka NIK/No. KK berulang')).closest('tr') as HTMLElement;
    expect(within(alertRow).getByText('Pak Ketua RW')).toBeInTheDocument();
    expect(within(alertRow).getByText('Tinggi')).toBeInTheDocument();
    expect(within(alertRow).getByText('12')).toBeInTheDocument();

    const rows = await screen.findAllByText('Transaksi kas');
    const logRow = rows.map((el) => el.closest('tr')).find((r): r is HTMLTableRowElement => r !== null) as HTMLElement;
    expect(within(logRow).getByText('Pak Hendra Bendahara')).toBeInTheDocument();
    expect(within(logRow).getByText('void_reason')).toBeInTheDocument();
    expect(within(logRow).getByText('11111111')).toBeInTheDocument();

    expect(screen.getByText('create_document')).toBeInTheDocument();
    expect(screen.getByText('Sistem')).toBeInTheDocument();
    expect(screen.getByText('+2 lainnya')).toBeInTheDocument();
  });

  it('lets ketua_rw read the log but hides the alerts panel', async () => {
    auth.roles = ['ketua_rw'];
    renderPage();
    expect(await screen.findByText('Riwayat perubahan')).toBeInTheDocument();
    expect(screen.queryByText('Peringatan keamanan')).not.toBeInTheDocument();
    expect(api.listSecurityAlerts).not.toHaveBeenCalled();
  });

  it('does not query anything for other roles', async () => {
    auth.roles = ['sekretaris'];
    renderPage();
    expect(await screen.findByText('Halaman ini khusus Admin Sistem dan Ketua RW')).toBeInTheDocument();
    expect(api.listAuditLogs).not.toHaveBeenCalled();
    expect(api.listSecurityAlerts).not.toHaveBeenCalled();
  });

  it('filters by date range and validates the range', async () => {
    renderPage();
    await screen.findByText('Riwayat perubahan');

    fireEvent.change(screen.getByLabelText('Dari tanggal'), { target: { value: '2026-12-10' } });
    fireEvent.change(screen.getByLabelText('Sampai tanggal'), { target: { value: '2026-12-01' } });
    expect(await screen.findByText('Tanggal akhir harus sama atau setelah tanggal awal.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Sampai tanggal'), { target: { value: '2026-12-11' } });

    await waitFor(() =>
      expect(api.listAuditLogs).toHaveBeenLastCalledWith(
        { actorId: '', table: '', action: '', fromDate: '2026-12-10', toDate: '2026-12-11' },
        null,
      ),
    );

    await userEvent.setup().click(screen.getByRole('button', { name: 'Atur ulang' }));
    await waitFor(() =>
      expect(api.listAuditLogs).toHaveBeenLastCalledWith(api.EMPTY_AUDIT_FILTERS, null),
    );
  });

  it('pages with a keyset cursor', async () => {
    const user = userEvent.setup();
    vi.mocked(api.listAuditLogs).mockResolvedValueOnce({
      rows: [entry(5)],
      nextCursor: { createdAt: '2026-12-12T05:00:00.123456+00:00', id: 5 },
    });
    renderPage();

    await user.click(await screen.findByRole('button', { name: 'Muat lebih banyak' }));
    await waitFor(() =>
      expect(api.listAuditLogs).toHaveBeenLastCalledWith(api.EMPTY_AUDIT_FILTERS, {
        createdAt: '2026-12-12T05:00:00.123456+00:00',
        id: 5,
      }),
    );
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Muat lebih banyak' })).not.toBeInTheDocument());
  });

  it('shows bulk export and new device alerts with their own wording', async () => {
    const base = {
      severity: 'medium' as const,
      alert_date: '2026-12-12',
      actor_id: 'user-3',
      actor_name: 'Bu Bendahara',
      first_at: '2026-12-12T01:00:00+00:00',
      last_at: '2026-12-12T02:00:00+00:00',
    };
    vi.mocked(api.listSecurityAlerts).mockResolvedValueOnce([
      { ...base, alert_key: 'bulk_export:user-3:2026-12-12', kind: 'bulk_export', event_count: 7 },
      { ...base, alert_key: 'new_device:user-3:2026-12-12', kind: 'new_device', event_count: 1 },
    ]);
    renderPage();

    const exportRow = (await screen.findByText('Ekspor data massal')).closest('tr') as HTMLElement;
    expect(within(exportRow).getByText('Bu Bendahara')).toBeInTheDocument();
    expect(within(exportRow).getByText('7')).toBeInTheDocument();
    expect(within(exportRow).getByText(/Lebih dari 5 ekspor atau 3\.000 baris/)).toBeInTheDocument();
    expect(screen.getByText('Login dari perangkat baru')).toBeInTheDocument();
  });

  it('shows the empty alert state', async () => {
    vi.mocked(api.listSecurityAlerts).mockResolvedValueOnce([]);
    renderPage();
    expect(await screen.findByText('Tidak ada peringatan dalam 7 hari terakhir.')).toBeInTheDocument();
  });
});

describe('startOfLocalDay', () => {
  it('converts an Asia/Jakarta calendar day to a UTC instant', () => {
    expect(api.startOfLocalDay('2026-12-10')).toBe('2026-12-09T17:00:00.000Z');
    expect(api.startOfLocalDay('2026-12-31', 1)).toBe('2026-12-31T17:00:00.000Z');
  });
});
