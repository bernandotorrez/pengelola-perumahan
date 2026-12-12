import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { reportSelectClass } from './AdminReportsPage';
import {
  assignReport,
  listReportAssignees,
  rateReport,
  updateReportStatus,
  type Report,
} from './api';

type ActionProps = { report: Report; estateId: string };
type ManageActionProps = ActionProps & {
  /** A linked maintenance ticket drives the report status, so the manual status form is hidden. */
  statusLocked?: boolean;
};
type ReportTransition = 'in_progress' | 'resolved' | 'rejected';

function useRefreshReport(reportId: string, estateId: string) {
  const client = useQueryClient();
  const { session } = useAuth();
  const userId = session?.user.id;
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ['report', estateId, userId, reportId] }),
      client.invalidateQueries({ queryKey: ['reports', estateId] }),
      client.invalidateQueries({ queryKey: ['report-thread', estateId, userId, reportId] }),
    ]);
}

export function ManageReportActions({ report, estateId, statusLocked = false }: ManageActionProps) {
  const { t } = useTranslation();
  const { session } = useAuth();
  const active = report.status === 'new' || report.status === 'in_progress';
  const refresh = useRefreshReport(report.id, estateId);
  const assignees = useQuery({
    queryKey: ['report-assignees', estateId, session?.user.id, report.id],
    queryFn: () => listReportAssignees(report.id),
    enabled: active && report.can_manage,
  });
  const assignment = useMutation({
    mutationFn: (userId: string) => assignReport(report.id, userId),
    onSuccess: refresh,
  });
  const statusChange = useMutation({
    mutationFn: ({ next, note }: { next: ReportTransition; note: string }) =>
      updateReportStatus(report.id, next, note),
    onSuccess: refresh,
  });
  const nextStates: ReportTransition[] =
    report.status === 'new' ? ['in_progress', 'rejected'] : ['resolved', 'rejected'];
  const [next, setNext] = useState<ReportTransition>(nextStates[0] ?? 'rejected');
  const error = assignment.error ?? statusChange.error ?? assignees.error;
  const noteRequired = next === 'resolved' || next === 'rejected';

  return (
    <Card className="space-y-4">
      <CardTitle>{t('reports.handling')}</CardTitle>
      <p>
        {t('reports.assignment_label', { name: report.assigned_name || t('reports.unassigned') })}
      </p>
      {active && (
        <>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              assignment.mutate(String(new FormData(event.currentTarget).get('assignee') ?? ''));
            }}
          >
            <FormField label={t('reports.assignee')}>
              <select
                key={report.assigned_to}
                className={reportSelectClass}
                name="assignee"
                defaultValue={report.assigned_to ?? ''}
                disabled={assignees.isPending}
              >
                <option value="">{t('reports.unassigned')}</option>
                {assignees.data?.map((item) => (
                  <option key={item.user_id} value={item.user_id}>
                    {item.full_name}
                  </option>
                ))}
              </select>
            </FormField>
            <Button
              type="submit"
              variant="outline"
              disabled={assignees.isPending}
              loading={assignment.isPending}
            >
              {t('reports.save_assignee')}
            </Button>
          </form>
          {!statusLocked && (
            <form
              className="space-y-3 border-t border-divider pt-4"
              onSubmit={(event) => {
                event.preventDefault();
                statusChange.mutate({
                  next,
                  note: String(new FormData(event.currentTarget).get('note') ?? ''),
                });
              }}
            >
              <FormField label={t('reports.next_status')}>
                <select
                  className={reportSelectClass}
                  value={next}
                  onChange={(event) => {
                    const status = nextStates.find((value) => value === event.target.value);
                    if (status) setNext(status);
                  }}
                >
                  {nextStates.map((value) => (
                    <option key={value} value={value}>
                      {t(`status.report.${value}`)}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField
                label={t(next === 'rejected' ? 'reports.rejection' : 'reports.note')}
                required={noteRequired}
              >
                <Textarea name="note" maxLength={1000} required={noteRequired} />
              </FormField>
              <Button type="submit" loading={statusChange.isPending}>
                {t('reports.save_status')}
              </Button>
            </form>
          )}
        </>
      )}
      {error && <Alert variant="danger">{t(toAppError(error).messageKey)}</Alert>}
    </Card>
  );
}

export function ReportRating({ report, estateId }: ActionProps) {
  const { t } = useTranslation();
  const refresh = useRefreshReport(report.id, estateId);
  const save = useMutation({
    mutationFn: (form: FormData) =>
      rateReport(report.id, Number(form.get('rating')), String(form.get('comment') ?? '')),
    onSuccess: refresh,
  });
  if (report.status !== 'resolved' || (!report.is_mine && !report.rating)) return null;
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    save.mutate(new FormData(event.currentTarget));
  }

  return (
    <Card className="space-y-3">
      <CardTitle>{t('reports.rating')}</CardTitle>
      {report.rating && <p role="status">{t('reports.rating_value', { rating: report.rating })}</p>}
      {!report.is_mine && report.rating_comment && (
        <p className="break-words">{report.rating_comment}</p>
      )}
      {report.is_mine && (
        <form onSubmit={submit} className="space-y-3">
          <FormField label={t('reports.rating_range')} required>
            <select
              className={reportSelectClass}
              name="rating"
              defaultValue={report.rating ?? ''}
              required
            >
              <option value="" disabled>
                {t('reports.choose_rating')}
              </option>
              {[1, 2, 3, 4, 5].map((rating) => (
                <option key={rating} value={rating}>
                  {rating}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label={t('reports.rating_comment')}>
            <Textarea name="comment" defaultValue={report.rating_comment ?? ''} maxLength={1000} />
          </FormField>
          {save.error && <Alert variant="danger">{t(toAppError(save.error).messageKey)}</Alert>}
          <Button type="submit" loading={save.isPending}>
            {t('reports.save_rating')}
          </Button>
        </form>
      )}
    </Card>
  );
}
