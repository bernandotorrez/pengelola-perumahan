import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Megaphone, Paperclip, Pin } from '@/components/icons';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime } from '@/lib/format';
import {
  listAnnouncements,
  listMyAnnouncementReads,
  type AnnouncementCategory,
} from './api';

const CATEGORIES: Array<{ value: 'all' | AnnouncementCategory; label: string }> = [
  { value: 'all', label: 'Semua' },
  { value: 'general', label: 'Umum' },
  { value: 'finance', label: 'Keuangan' },
  { value: 'security', label: 'Keamanan' },
  { value: 'event', label: 'Kegiatan' },
  { value: 'cleanliness', label: 'Kebersihan' },
  { value: 'emergency', label: 'Darurat' },
];

export function ResidentAnnouncementsPage() {
  const { t } = useTranslation();
  const [selectedCategory, setSelectedCategory] = useState<'all' | AnnouncementCategory>('all');

  const feedQuery = useQuery({
    queryKey: ['announcements', 'feed'],
    queryFn: listAnnouncements,
  });

  const readsQuery = useQuery({
    queryKey: ['announcements', 'reads'],
    queryFn: listMyAnnouncementReads,
  });

  const readSet = useMemo(() => new Set(readsQuery.data ?? []), [readsQuery.data]);

  const published = useMemo(
    () =>
      (feedQuery.data ?? []).filter(
        (item) =>
          item.status === 'published' &&
          (selectedCategory === 'all' || item.category === selectedCategory),
      ),
    [feedQuery.data, selectedCategory],
  );

  const pinned = published.filter((a) => a.is_pinned);
  const regular = published.filter((a) => !a.is_pinned);

  function renderCard(item: (typeof published)[number]) {
    const isUnread = !readSet.has(item.id);
    return (
      <Card key={item.id} className={isUnread ? 'border-action/50' : undefined}>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              {item.is_pinned ? (
                <Pin className="h-4 w-4 shrink-0 text-action" aria-label="Disematkan" />
              ) : null}
              <CardTitle className="text-base">
                <Link
                  to="/info/$id"
                  params={{ id: item.id }}
                  className="hover:underline focus-visible:underline"
                >
                  {item.title}
                </Link>
              </CardTitle>
            </div>
            <div className="flex items-center gap-2">
              {isUnread ? (
                <span className="inline-flex items-center rounded-full bg-info-soft px-2.5 py-0.5 text-xs font-medium text-info-text">
                  Belum dibaca
                </span>
              ) : (
                <span className="inline-flex items-center rounded-full border border-divider px-2.5 py-0.5 text-xs font-medium text-text-muted">
                  Sudah dibaca
                </span>
              )}
              <span className="inline-flex items-center rounded-full border border-divider px-2.5 py-0.5 text-xs font-medium text-text-muted">
                {t(`enums.announcement_category.${item.category}`)}
              </span>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-2 text-sm text-text-muted">
          <span>{formatDateTime(item.published_at ?? item.created_at)}</span>
          <div className="flex items-center gap-3">
            {item.attachment_paths.length > 0 ? (
              <span className="inline-flex items-center gap-1 text-xs">
                <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                {item.attachment_paths.length} lampiran
              </span>
            ) : null}
            <Button asChild size="sm" variant="ghost">
              <Link to="/info/$id" params={{ id: item.id }}>
                Baca selengkapnya
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Info & Pengumuman"
        subtitle="Informasi resmi dari pengurus RW/RT dan keamanan KIR 2."
      />

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter kategori pengumuman">
        {CATEGORIES.map((cat) => (
          <Button
            key={cat.value}
            type="button"
            size="sm"
            variant={selectedCategory === cat.value ? 'primary' : 'outline'}
            aria-pressed={selectedCategory === cat.value}
            onClick={() => setSelectedCategory(cat.value)}
          >
            {cat.label}
          </Button>
        ))}
      </div>

      {feedQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-28 w-full" />
          <Skeleton className="h-28 w-full" />
        </div>
      ) : published.length === 0 ? (
        <EmptyState
          icon={<Megaphone className="h-6 w-6" aria-hidden="true" />}
          title="Belum ada pengumuman"
          description="Pengumuman resmi untuk kategori ini akan tampil di sini."
        />
      ) : (
        <div className="space-y-6">
          {pinned.length > 0 ? (
            <section aria-labelledby="pinned-heading" className="space-y-3">
              <h2 id="pinned-heading" className="text-sm font-semibold text-text-muted">
                Pengumuman Disematkan
              </h2>
              <div className="space-y-3">{pinned.map(renderCard)}</div>
            </section>
          ) : null}

          {regular.length > 0 ? (
            <section aria-labelledby="latest-heading" className="space-y-3">
              <h2 id="latest-heading" className="text-sm font-semibold text-text-muted">
                Terbaru
              </h2>
              <div className="space-y-3">{regular.map(renderCard)}</div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
