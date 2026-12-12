import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Card, CardTitle } from '@/components/ui/card';
import { toAppError } from '@/lib/errors';
import type { Poll, PollResults } from './api';

export function VotingResultsPanel({
  poll,
  results,
  error,
  loading,
}: {
  poll: Poll;
  results: PollResults | null | undefined;
  error: Error | null;
  loading: boolean;
}) {
  const { t } = useTranslation();
  const decimal = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });

  return (
    <Card className="space-y-4">
      <CardTitle>{t('voting.results')}</CardTitle>
      {loading && <p role="status">{t('common.loading')}</p>}
      {error && <Alert variant="warning">{t(toAppError(error).messageKey)}</Alert>}
      {results && (
        <>
          <div className="flex flex-wrap justify-between gap-2">
            <p>
              {t('voting.participation', {
                voted: results.voted_units,
                eligible: results.eligible_units,
                percent: decimal.format(results.participation_percent),
              })}
            </p>
            <p>
              {t(results.quorum_met ? 'voting.quorum_met' : 'voting.quorum_waiting', {
                percent: poll.quorum_percent,
              })}
            </p>
          </div>
          {results.options ? (
            <>
              <ul className="space-y-3" aria-label={t('voting.result_chart')}>
                {results.options.map((option) => (
                  <li key={option.id} className="space-y-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="break-words">{option.label}</span>
                      <span className="num shrink-0">{decimal.format(option.percent)}%</span>
                    </div>
                    <div className="h-3 rounded-full bg-surface-subtle" aria-hidden="true">
                      <div
                        className="h-full rounded-full bg-action"
                        style={{ width: `${option.percent}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
              <table className="w-full text-left text-sm">
                <caption className="sr-only">{t('voting.result_table')}</caption>
                <thead>
                  <tr className="border-b border-divider">
                    <th scope="col" className="py-2">
                      {t('voting.choice')}
                    </th>
                    <th scope="col" className="px-2 py-2 text-right">
                      {t('voting.votes')}
                    </th>
                    <th scope="col" className="py-2 text-right">
                      {t('voting.percent')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {results.options.map((option) => (
                    <tr key={option.id} className="border-b border-divider">
                      <th scope="row" className="break-words py-2 font-medium">
                        {option.label}
                      </th>
                      <td className="num px-2 py-2 text-right">{option.votes}</td>
                      <td className="num py-2 text-right">{decimal.format(option.percent)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : (
            <p className="text-sm text-text-muted">
              {t(
                poll.status === 'open' && poll.results_visibility === 'after_close'
                  ? 'voting.after_close'
                  : 'voting.results_minimum',
              )}
            </p>
          )}
        </>
      )}
    </Card>
  );
}
