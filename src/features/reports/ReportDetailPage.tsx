import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StatusBadge } from '@/components/common/StatusBadge';
import { PageHeader } from '@/components/layout/PageHeader';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/useAuth';
import { toAppError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { ReportRating } from './ManageReportActions';
import {
  addReportComment,
  readReport,
  readReportPhotoUrls,
  readReportThread,
  type Report,
} from './api';

export function ReportDetailPage({
  id,
  staff = false,
  actions,
}: {
  id: string;
  staff?: boolean;
  actions?: (report: Report, estateId: string) => ReactNode;
}) {
  const { t } = useTranslation();
  const { claims, session } = useAuth();
  const estateId = claims?.estate_id ?? '';
  const userId = session?.user.id ?? '';
  const report = useQuery({
    queryKey: ['report', estateId, userId, id, staff],
    queryFn: () => readReport(id, staff),
    enabled: Boolean(estateId && userId),
  });
  const data = report.data;
  const paths = data?.photo_paths ?? [];
  const photos = useQuery({
    queryKey: ['report-photos', estateId, userId, id, paths],
    queryFn: () => readReportPhotoUrls(paths),
    enabled: Boolean(paths.length),
    staleTime: 4 * 60_000,
    refetchInterval: 4 * 60_000,
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title={data?.title ?? t('reports.title')}
        backTo={staff ? '/admin/laporan' : '/lapor'}
      />
      {report.isPending && <p role="status">{t('common.loading')}</p>}
      {report.error && <Alert variant="danger">{t(toAppError(report.error).messageKey)}</Alert>}
      {report.isSuccess && !data && <Alert variant="warning">{t('reports.not_found')}</Alert>}
      {data && (
        <>
          <Card className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge domain="report" value={data.status} />
              <span>{t(`reports.categories.${data.category}`)}</span>
              <span className="text-sm text-text-muted">{formatDateTime(data.created_at)}</span>
            </div>
            {staff && data.reporter_name && (
              <p className="break-words text-sm">
                {t('reports.reporter', { name: data.reporter_name })}
                {data.unit_label && ` · ${data.unit_label}`}
                {data.rt_name && ` · ${data.rt_name}`}
              </p>
            )}
            <p className="break-words whitespace-pre-wrap">{data.description}</p>
            {data.location_text && (
              <p className="break-words text-sm">
                {t('reports.at_location', { location: data.location_text })}
              </p>
            )}
            {data.is_mine && <p className="text-sm">{t(`reports.${data.visibility}`)}</p>}
            {data.rejection_reason && (
              <Alert variant="warning" title={t('reports.rejection')}>
                {data.rejection_reason}
              </Alert>
            )}
            {data.resolution_note && (
              <p className="break-words">
                {t('reports.resolution', { note: data.resolution_note })}
              </p>
            )}
            {photos.error && <Alert variant="warning">{t('reports.photos_unavailable')}</Alert>}
            {photos.isFetching && !photos.data && <p role="status">{t('common.loading')}</p>}
            {photos.data && (
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {photos.data.map((url, index) => (
                  <li key={paths[index]}>
                    {url ? (
                      <a
                        className="focus-ring block rounded-[10px]"
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <img
                          className="max-h-72 w-full rounded-[10px] bg-surface-subtle object-contain"
                          src={url}
                          alt={t('reports.photo_alt', {
                            title: data.title,
                            index: index + 1,
                            total: paths.length,
                          })}
                          loading="lazy"
                        />
                      </a>
                    ) : (
                      <p className="text-sm">{t('reports.photos_unavailable')}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {actions?.(data, estateId)}
          <ReportRating key={data.id} report={data} estateId={estateId} />
          <ReportThread report={data} estateId={estateId} staff={staff} />
        </>
      )}
    </div>
  );
}

function ReportThread({
  report,
  estateId,
  staff,
}: {
  report: Report;
  estateId: string;
  staff: boolean;
}) {
  const { t } = useTranslation();
  const { session } = useAuth();
  const client = useQueryClient();
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const queryKey = ['report-thread', estateId, session?.user.id, report.id];
  const thread = useQuery({
    queryKey,
    queryFn: () => readReportThread(estateId, report.id),
  });
  const comment = useMutation({
    mutationFn: () => addReportComment(report.id, body, internal && staff && report.can_manage),
    onSuccess: () => {
      setBody('');
      setInternal(false);
      void client.invalidateQueries({ queryKey });
    },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    comment.mutate();
  }
  const canReply = report.is_mine || (staff && report.can_manage);

  return (
    <>
      {thread.isPending && <p role="status">{t('common.loading')}</p>}
      {thread.error && <Alert variant="danger">{t(toAppError(thread.error).messageKey)}</Alert>}
      <Card className="space-y-3">
        <CardTitle>{t('reports.timeline')}</CardTitle>
        <ol className="space-y-3 border-s-2 border-divider ps-4">
          {thread.data?.events.map((event) => (
            <li key={event.id} className="flex flex-wrap items-center gap-2">
              <StatusBadge domain="report" value={event.to_status} />
              <span className="text-sm text-text-muted">{formatDateTime(event.created_at)}</span>
            </li>
          ))}
        </ol>
      </Card>
      <Card className="space-y-4">
        <CardTitle>{t('reports.comments')}</CardTitle>
        {thread.isSuccess && thread.data.comments.length === 0 && <p>{t('reports.no_comments')}</p>}
        <ul className="divide-y divide-divider">
          {thread.data?.comments.map((message) => (
            <li key={message.id} className="space-y-1 py-3">
              <p className="text-sm text-text-muted">
                {formatDateTime(message.created_at)}
                {message.is_internal && ` · ${t('reports.internal')}`}
              </p>
              <p className="break-words whitespace-pre-wrap">{message.body}</p>
            </li>
          ))}
        </ul>
        {canReply && (
          <form className="space-y-3" onSubmit={submit}>
            <FormField label={t('reports.add_comment')} required>
              <Textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                required
                maxLength={1000}
              />
            </FormField>
            {staff && report.can_manage && (
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  checked={internal}
                  onChange={(event) => setInternal(event.target.checked)}
                />
                {t('reports.internal')}
              </label>
            )}
            {comment.error && (
              <Alert variant="danger">{t(toAppError(comment.error).messageKey)}</Alert>
            )}
            <Button type="submit" loading={comment.isPending} disabled={!body.trim()}>
              {t('reports.send_comment')}
            </Button>
          </form>
        )}
      </Card>
    </>
  );
}
