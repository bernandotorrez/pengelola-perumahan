import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import '@/app/i18n';
import { ResidentAnnouncementsWidget } from './ResidentAnnouncementsWidget';
import type { HomeAnnouncement } from './residentDashboardApi';

vi.mock('@tanstack/react-router', async () => {
  const actual =
    await vi.importActual<typeof import('@tanstack/react-router')>('@tanstack/react-router');
  return {
    ...actual,
    Link: ({
      children,
      to,
      params,
      ...rest
    }: {
      children: React.ReactNode;
      to: string;
      params?: Record<string, string>;
    }) => (
      <a href={params ? to.replace('$id', params.id ?? '') : to} {...rest}>
        {children}
      </a>
    ),
  };
});

const NOW = new Date('2026-12-14T05:00:00Z');
const items: HomeAnnouncement[] = [
  {
    id: 'a-1',
    title: 'Kerja bakti Minggu 14 Desember',
    category: 'event',
    is_pinned: true,
    published_at: '2026-12-14T03:00:00Z',
    created_at: '2026-12-13T03:00:00Z',
  },
  {
    id: 'a-2',
    title: 'Jadwal fogging Blok A sampai D',
    category: 'cleanliness',
    is_pinned: false,
    published_at: null,
    created_at: '2026-12-11T05:00:00Z',
  },
];

function renderWidget(props: Partial<React.ComponentProps<typeof ResidentAnnouncementsWidget>> = {}) {
  return render(
    <ResidentAnnouncementsWidget
      items={items}
      isLoading={false}
      isError={false}
      onRetry={() => undefined}
      now={NOW}
      {...props}
    />,
  );
}

describe('ResidentAnnouncementsWidget', () => {
  it('shows category, pinned marker, relative and absolute date and links to the detail page', () => {
    renderWidget();
    expect(screen.getByRole('heading', { level: 2, name: 'Pengumuman terbaru' })).toBeInTheDocument();
    const pinned = screen.getByRole('link', { name: /Kerja bakti Minggu 14 Desember/ });
    expect(pinned).toHaveAttribute('href', '/info/a-1');
    expect(pinned).toHaveTextContent('Kegiatan');
    expect(pinned).toHaveTextContent('Disematkan');
    expect(pinned).toHaveTextContent('2 jam yang lalu · 14 Des 2026');
    const regular = screen.getByRole('link', { name: /Jadwal fogging/ });
    expect(regular).toHaveTextContent('Kebersihan');
    expect(regular).not.toHaveTextContent('Disematkan');
    expect(regular).toHaveTextContent('3 hari yang lalu · 11 Des 2026');
  });

  it('always offers the full list', () => {
    renderWidget();
    expect(screen.getByRole('link', { name: 'Lihat semua pengumuman' })).toHaveAttribute(
      'href',
      '/info',
    );
  });

  it('shows an empty message, a loading status and a retry button on error', async () => {
    const onRetry = vi.fn();
    const { rerender } = renderWidget({ items: [] });
    expect(screen.getByText('Belum ada pengumuman.')).toBeInTheDocument();

    rerender(
      <ResidentAnnouncementsWidget items={undefined} isLoading isError={false} onRetry={onRetry} />,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Memuat');

    rerender(
      <ResidentAnnouncementsWidget items={undefined} isLoading={false} isError onRetry={onRetry} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Muat ulang pengumuman' }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
