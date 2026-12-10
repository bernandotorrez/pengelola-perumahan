import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AnnouncementDetailPage } from './AnnouncementDetailPage';
import { ResidentAnnouncementsPage } from './ResidentAnnouncementsPage';
import * as api from './api';

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

vi.mock('@tanstack/react-router', async () => {
  const actual = await vi.importActual<typeof import('@tanstack/react-router')>(
    '@tanstack/react-router',
  );
  return {
    ...actual,
    Link: ({
      children,
      to,
      ...rest
    }: {
      children: React.ReactNode;
      to: string;
      params?: Record<string, string>;
    }) => (
      <a href={to} {...rest}>
        {children}
      </a>
    ),
  };
});

vi.mock('@/features/auth/useAuth', () => ({
  useAuth: () => ({
    session: { user: { id: 'user-1' } },
    claims: { estate_id: 'est-1', roles: ['warga'], rt_scopes: [] },
  }),
}));

vi.mock('./api', () => ({
  listAnnouncements: vi.fn(async () => [
    {
      id: 'ann-1',
      estate_id: 'est-1',
      author_id: 'sek-1',
      title: 'Kerja Bakti Minggu Ini',
      body_md: 'Kumpul di pos utama pukul 07.00.',
      category: 'event',
      audience_type: 'all',
      audience_rt_ids: [],
      audience_block_ids: [],
      audience_roles: [],
      attachment_paths: [],
      is_pinned: true,
      pinned_at: '2026-12-10T01:00:00Z',
      send_push: true,
      status: 'published',
      publish_at: null,
      published_at: '2026-12-10T01:00:00Z',
      expires_at: null,
      created_at: '2026-12-10T01:00:00Z',
      updated_at: '2026-12-10T01:00:00Z',
    },
    {
      id: 'ann-2',
      estate_id: 'est-1',
      author_id: 'sek-1',
      title: 'Iuran IPL Desember',
      body_md: 'Mohon melunasi sebelum tanggal 10.',
      category: 'finance',
      audience_type: 'all',
      audience_rt_ids: [],
      audience_block_ids: [],
      audience_roles: [],
      attachment_paths: [],
      is_pinned: false,
      pinned_at: null,
      send_push: false,
      status: 'published',
      publish_at: null,
      published_at: '2026-12-09T01:00:00Z',
      expires_at: null,
      created_at: '2026-12-09T01:00:00Z',
      updated_at: '2026-12-09T01:00:00Z',
    },
  ]),
  listMyAnnouncementReads: vi.fn(async () => ['ann-2']),
  getAnnouncementById: vi.fn(async () => ({
    id: 'ann-1',
    estate_id: 'est-1',
    author_id: 'user-1',
    title: 'Kerja Bakti Minggu Ini',
    body_md: '**Bawa cangkul.** <script>alert("xss")</script>',
    category: 'event',
    audience_type: 'all',
    audience_rt_ids: [],
    audience_block_ids: [],
    audience_roles: [],
    attachment_paths: [],
    is_pinned: true,
    pinned_at: '2026-12-10T01:00:00Z',
    send_push: true,
    status: 'published',
    publish_at: null,
    published_at: '2026-12-10T01:00:00Z',
    expires_at: null,
    created_at: '2026-12-10T01:00:00Z',
    updated_at: '2026-12-10T01:00:00Z',
  })),
  markAnnouncementRead: vi.fn(async () => undefined),
  getAnnouncementReadStats: vi.fn(async () => ({
    read_users: 12,
    read_units: 10,
    audience_units: 60,
  })),
  createAnnouncementAttachmentUrl: vi.fn(async () => 'https://example.com/signed.pdf'),
}));

describe('ResidentAnnouncementsPage & AnnouncementDetailPage', () => {
  it('displays pinned & unread announcements and filters by category', async () => {
    const user = userEvent.setup();
    renderWithQuery(<ResidentAnnouncementsPage />);

    expect(await screen.findByText('Kerja Bakti Minggu Ini')).toBeInTheDocument();
    expect(screen.getByText('Iuran IPL Desember')).toBeInTheDocument();
    expect(screen.getByText('Belum dibaca')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Keuangan' }));
    expect(screen.queryByText('Kerja Bakti Minggu Ini')).not.toBeInTheDocument();
    expect(screen.getByText('Iuran IPL Desember')).toBeInTheDocument();
  });

  it('sanitizes markdown XSS, marks announcement read, and shows author read stats', async () => {
    const { container } = renderWithQuery(<AnnouncementDetailPage announcementId="ann-1" />);

    expect(await screen.findByText('Kerja Bakti Minggu Ini')).toBeInTheDocument();
    expect(screen.getByText('Bawa cangkul.')).toBeInTheDocument();
    expect(container.querySelector('script')).toBeNull();

    await waitFor(() => {
      expect(api.markAnnouncementRead).toHaveBeenCalledWith('ann-1');
    });
    expect(await screen.findByText(/Dibaca 10 \/ 60 rumah/)).toBeInTheDocument();
  });
});
