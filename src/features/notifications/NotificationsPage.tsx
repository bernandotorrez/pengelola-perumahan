import { useNavigate } from '@tanstack/react-router';
import { Bell, CheckCheck, Settings2 } from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PushRegistrationSection } from '@/features/push/PushRegistrationSection';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationPreferences,
  useNotificationsList,
  useUnreadNotificationsCount,
  useUpdateNotificationPreference,
} from './useNotifications';

const PREF_CATEGORIES = [
  'panic',
  'billing',
  'payment',
  'announcement',
  'visitor',
  'report',
  'loan',
  'event',
  'poll',
  'system',
] as const;

const LOCKED_CATEGORIES = new Set<string>(['panic', 'billing']);

export function NotificationsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [prefsOpen, setPrefsOpen] = useState(false);

  const list = useNotificationsList(filter === 'unread');
  const { isLoading } = list;
  const items = list.data?.pages.flatMap((page) => page.rows);
  // The button follows the server count: the rows loaded so far may all be read while older ones are not.
  const { data: unreadTotal = 0 } = useUnreadNotificationsCount();
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();
  const { data: prefs } = useNotificationPreferences();
  const updatePref = useUpdateNotificationPreference();

  const prefMap = new Map((prefs ?? []).map((p) => [p.category, p.push_enabled]));

  async function handleOpenNotification(id: string, link: string | null) {
    try {
      await markRead.mutateAsync(id);
    } catch {
      // Navigation still proceeds even if read update races
    }
    if (link && link.startsWith('/')) {
      await navigate({ href: link });
    }
  }

  async function handleMarkAllRead() {
    try {
      await markAllRead.mutateAsync();
      toast.success(t('notifications.marked_all_read'));
    } catch (err: unknown) {
      const appErr = toAppError(err);
      toast.error(t(appErr.messageKey, t('errors.unknown')));
    }
  }

  async function handleTogglePreference(category: string, checked: boolean) {
    try {
      await updatePref.mutateAsync({ category, pushEnabled: checked });
      toast.success(t('notifications.preferences_saved'));
    } catch (err: unknown) {
      const appErr = toAppError(err);
      toast.error(t(appErr.messageKey, t('errors.unknown')));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('notifications.title')}
        subtitle={t('notifications.subtitle')}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setPrefsOpen(true)}>
              <Settings2 className="h-4 w-4" aria-hidden="true" />
              <span>Preferensi</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={markAllRead.isPending || unreadTotal === 0}
              onClick={handleMarkAllRead}
            >
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              <span>{t('notifications.mark_all_read')}</span>
            </Button>
          </div>
        }
      />

      <Tabs
        value={filter}
        onValueChange={(value) => setFilter(value === 'unread' ? 'unread' : 'all')}
      >
        <TabsList>
          <TabsTrigger value="all">{t('notifications.filter_all')}</TabsTrigger>
          <TabsTrigger value="unread">{t('notifications.filter_unread')}</TabsTrigger>
        </TabsList>

        <TabsContent value={filter} className="pt-4">
          {isLoading ? (
            <div className="space-y-3" aria-label={t('common.loading')}>
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : !items || items.length === 0 ? (
            <EmptyState
              icon={<Bell className="h-6 w-6" aria-hidden="true" />}
              title={
                filter === 'unread' ? t('notifications.empty_unread') : t('notifications.empty')
              }
              description="Notifikasi baru akan muncul di sini secara langsung."
            />
          ) : (
            <ul className="space-y-3">
              {items.map((item) => {
                const isUnread = item.read_at === null;
                return (
                  <li key={item.id}>
                    <Card className={isUnread ? 'border-action/50 bg-action-soft/30' : undefined}>
                      <CardHeader className="pb-2">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <CardTitle className="text-base">{item.title}</CardTitle>
                          <div className="flex items-center gap-2">
                            {isUnread ? (
                              <span className="inline-flex items-center rounded-full bg-info-soft px-2.5 py-0.5 text-xs font-semibold text-info-text">
                                Baru
                              </span>
                            ) : null}
                            <span className="text-xs text-text-subtle">
                              {formatDateTime(item.created_at)}
                            </span>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <p className="text-sm text-text-muted">{item.body}</p>
                        <div className="flex flex-wrap gap-2">
                          {item.link ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => handleOpenNotification(item.id, item.link)}
                            >
                              Buka halaman
                            </Button>
                          ) : isUnread ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenNotification(item.id, null)}
                            >
                              Tandai dibaca
                            </Button>
                          ) : null}
                        </div>
                      </CardContent>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
          {list.hasNextPage ? (
            <div className="flex justify-center pt-4">
              <Button
                type="button"
                variant="outline"
                loading={list.isFetchingNextPage}
                onClick={() => void list.fetchNextPage()}
              >
                {t('notifications.load_more')}
              </Button>
            </div>
          ) : null}
        </TabsContent>
      </Tabs>

      <Dialog open={prefsOpen} onOpenChange={setPrefsOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('notifications.preferences_title')}</DialogTitle>
            <DialogDescription>
              Notifikasi darurat dan tagihan selalu aktif untuk keamanan warga.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 pt-2">
            <PushRegistrationSection />
            {PREF_CATEGORIES.map((category) => {
              const locked = LOCKED_CATEGORIES.has(category);
              const enabled = locked ? true : (prefMap.get(category) ?? true);
              const switchId = `notif-pref-${category}`;
              return (
                <div
                  key={category}
                  className="flex items-center justify-between gap-4 rounded-xl border border-divider px-3 py-2.5"
                >
                  <label htmlFor={switchId} className="space-y-0.5 text-sm">
                    <span className="block font-medium text-text">
                      {t(`notifications.categories.${category}`)}
                    </span>
                    {locked ? (
                      <span className="block text-xs text-text-subtle">
                        {t('notifications.preferences_locked')}
                      </span>
                    ) : null}
                  </label>
                  <Switch
                    id={switchId}
                    checked={enabled}
                    disabled={locked || updatePref.isPending}
                    onCheckedChange={(checked) => handleTogglePreference(category, checked)}
                  />
                </div>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
