import { Link } from '@tanstack/react-router';
import { ChevronRight, Megaphone, Pin } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/lib/format';
import { formatRelative, type HomeAnnouncement } from './residentDashboardApi';

interface ResidentAnnouncementsWidgetProps {
  items: HomeAnnouncement[] | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  /** Injected so relative dates are deterministic in tests. */
  now?: Date;
}

/** Latest announcements: category, pinned marker, relative and absolute date, link to the detail page. */
export function ResidentAnnouncementsWidget({
  items,
  isLoading,
  isError,
  onRetry,
  now,
}: ResidentAnnouncementsWidgetProps) {
  const { t } = useTranslation();

  return (
    <section aria-labelledby="home-news" className="space-y-3">
      <h2 id="home-news" className="flex items-center gap-2 text-lg font-bold">
        <Megaphone className="size-5 shrink-0 text-action" aria-hidden="true" />
        {t('home.latest')}
      </h2>
      {isLoading ? (
        <div role="status" className="space-y-2">
          <span className="sr-only">{t('common.loading')}</span>
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
        </div>
      ) : isError ? (
        <Button variant="outline" className="min-h-11" onClick={onRetry}>
          {t('home.newsRetry')}
        </Button>
      ) : items?.length ? (
        <ul className="divide-y divide-divider overflow-hidden rounded-2xl border border-divider bg-surface shadow-sm">
          {items.map((item) => {
            const published = item.published_at ?? item.created_at;
            return (
              <li key={item.id}>
                <Link
                  to="/info/$id"
                  params={{ id: item.id }}
                  className="sp-focus flex min-h-[72px] items-center gap-3 px-4 py-3.5 hover:bg-surface-subtle"
                >
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
                      <span className="rounded-full bg-action-soft px-2.5 py-0.5 text-action-soft-text">
                        {t(`enums.announcement_category.${item.category}`)}
                      </span>
                      {item.is_pinned ? (
                        <span className="inline-flex items-center gap-1 text-text">
                          <Pin className="size-4 shrink-0 text-action" aria-hidden="true" />
                          {t('home.pinned')}
                        </span>
                      ) : null}
                    </span>
                    <span className="block text-base font-semibold break-words">{item.title}</span>
                    <time dateTime={published} className="block text-sm text-text-muted">
                      {t('residentHome.news.date', {
                        relative: formatRelative(published, now),
                        date: formatDate(published),
                      })}
                    </time>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-text-muted" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-text-muted">{t('home.noNews')}</p>
      )}
      <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto">
        <Link to="/info">{t('home.allNews')}</Link>
      </Button>
    </section>
  );
}
