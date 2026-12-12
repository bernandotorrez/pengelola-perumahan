import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { listResidentPolls } from './api';

export function VotingListPage() {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const polls = useQuery({
    queryKey: ['voting', 'resident-polls', estateId, session?.user.id],
    queryFn: () => listResidentPolls(estateId),
    enabled: Boolean(estateId),
    refetchInterval: 60_000,
  });
  const rows = polls.data ?? [];
  const current = rows.filter((poll) => poll.status === 'open');
  const past = rows.filter((poll) => poll.status !== 'open');

  return (
    <div className="space-y-6">
      <PageHeader title={t('voting.title')} />
      {polls.isPending && <p role="status">{t('common.loading')}</p>}
      {polls.error && <Alert variant="danger">{t(toAppError(polls.error).messageKey)}</Alert>}
      {polls.isSuccess && (
        <section className="space-y-3" aria-labelledby="open-polls">
          <h2 id="open-polls" className="text-lg font-semibold">
            {t('voting.current')}
          </h2>
          {current.length === 0 ? <p>{t('voting.none_open')}</p> : <VotingList polls={current} />}
        </section>
      )}
      {past.length > 0 && (
        <section className="space-y-3" aria-labelledby="past-polls">
          <h2 id="past-polls" className="text-lg font-semibold">
            {t('voting.past')}
          </h2>
          <VotingList polls={past} />
        </section>
      )}
    </div>
  );
}

function VotingList({ polls }: { polls: Awaited<ReturnType<typeof listResidentPolls>> }) {
  const { t } = useTranslation();
  return (
    <ul className="space-y-3">
      {polls.map((poll) => (
        <li key={poll.id}>
          <Card>
            <Link
              to="/voting/$id"
              params={{ id: poll.id }}
              className="focus-ring inline-flex min-h-11 items-center break-words font-semibold text-action underline underline-offset-4"
            >
              {poll.title}
            </Link>
            <p className="text-sm text-text-muted">
              {t(`voting.status.${poll.status}`)} ·{' '}
              {t('voting.closes', { time: formatDateTime(poll.closes_at) })}
            </p>
          </Card>
        </li>
      ))}
    </ul>
  );
}
