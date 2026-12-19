import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Bell, CalendarDays, Users } from '@/components/icons';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { toAppError } from '@/lib/errors';
import { joinClub, leaveClub, type ClubRow } from './api';
import { CLUBS_QUERY_KEY, useClubs } from './ClubBadge';

const dateTime = new Intl.DateTimeFormat('id-ID', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Jakarta',
});

export function ClubDirectoryPage() {
  const { t } = useTranslation();
  const clubs = useClubs();
  const rows = clubs.data ?? [];

  return (
    <div className="space-y-5">
      <PageHeader title={t('clubs.heading')} backTo="/" />
      <p className="flex items-start gap-2 text-sm text-text-muted">
        <Bell className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{t('clubs.intro')}</span>
      </p>
      <Button asChild variant="outline" size="sm">
        <Link to="/kegiatan">
          <CalendarDays className="h-4 w-4" aria-hidden="true" />
          <span>{t('clubs.open_calendar')}</span>
        </Link>
      </Button>

      {clubs.isPending ? <Skeleton className="h-32 w-full" /> : null}
      {clubs.isError ? <Alert variant="danger" title={t('clubs.load_error')} /> : null}
      {clubs.isSuccess && rows.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" aria-hidden="true" />}
          title={t('clubs.empty')}
          description={t('clubs.empty_hint')}
        />
      ) : null}
      <ul className="grid gap-4 sm:grid-cols-2">
        {rows.map((club) => (
          <li key={club.id}>
            <ClubCard club={club} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function ClubCard({ club }: { club: ClubRow }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const toggle = useMutation({
    mutationFn: () => (club.is_member ? leaveClub(club.id) : joinClub(club.id)),
    onSuccess: () => {
      toast.success(
        club.is_member ? t('clubs.left', { name: club.name }) : t('clubs.joined', { name: club.name }),
      );
      void queryClient.invalidateQueries({ queryKey: CLUBS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ['events'] });
    },
    onError: (error) => toast.error(t(toAppError(error).messageKey, t('errors.unknown'))),
  });

  return (
    <Card className="h-full space-y-3">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="wrap-break-word text-lg font-semibold">{club.name}</h2>
          {club.sport ? (
            <span className="rounded-full bg-surface-subtle px-2 py-0.5 text-xs font-semibold text-text-muted">
              {club.sport}
            </span>
          ) : null}
          {club.is_member ? (
            <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success-text">
              {t('clubs.member')}
            </span>
          ) : null}
        </div>
        {club.description ? <p className="text-sm text-text-muted">{club.description}</p> : null}
      </div>
      <p className="flex items-center gap-1.5 text-sm text-text-muted">
        <Users className="h-4 w-4" aria-hidden="true" />
        <span>{t('clubs.members', { count: club.member_count })}</span>
      </p>
      <p className="text-sm text-text-muted">
        {club.next_event_at
          ? t('clubs.next_event', { time: dateTime.format(new Date(club.next_event_at)) })
          : t('clubs.no_event')}
      </p>
      <Button
        type="button"
        variant={club.is_member ? 'outline' : 'primary'}
        loading={toggle.isPending}
        aria-label={
          club.is_member ? t('clubs.leave_label', { name: club.name }) : t('clubs.join_label', { name: club.name })
        }
        onClick={() => toggle.mutate()}
      >
        {club.is_member ? t('clubs.leave') : t('clubs.join')}
      </Button>
    </Card>
  );
}
