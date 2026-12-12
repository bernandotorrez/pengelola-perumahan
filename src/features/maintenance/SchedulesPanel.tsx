import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CalendarDays, Plus } from '@/components/icons';
import { EmptyState } from '@/components/common/EmptyState';
import { DataPanel } from '@/components/dashboard/DataPanel';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/format';
import { toAppError } from '@/lib/errors';
import { useOperationsAccess } from './access';
import { listSchedules, saveSchedule, type Schedule, type ScheduleDraft } from './api';
import { ScheduleDialog } from './ScheduleDialog';

export function SchedulesPanel() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const { estateId, scope, canManageOperations } = useOperationsAccess();
  const [editor, setEditor] = useState<{ schedule: Schedule | null } | null>(null);

  const schedules = useQuery({
    queryKey: ['maintenance', estateId, 'schedules', ...scope],
    queryFn: () => listSchedules(estateId),
    enabled: Boolean(estateId),
  });
  const save = useMutation({
    mutationFn: (draft: ScheduleDraft) => saveSchedule(estateId, editor?.schedule ?? null, draft),
    onSuccess: () => {
      setEditor(null);
      void client.invalidateQueries({ queryKey: ['maintenance', estateId, 'schedules'] });
      toast.success(t('maintenance.schedule_saved'));
    },
  });

  function open(schedule: Schedule | null) {
    save.reset();
    setEditor({ schedule });
  }

  return (
    <div className="space-y-5">
      {schedules.isPending && <p role="status">{t('common.loading')}</p>}
      {schedules.isError && (
        <Alert
          variant="danger"
          title={t(toAppError(schedules.error).messageKey)}
          action={
            <Button variant="outline" onClick={() => void schedules.refetch()}>
              {t('common.retry')}
            </Button>
          }
        />
      )}
      {schedules.isSuccess &&
        (schedules.data.length === 0 ? (
          <EmptyState
            title={t('maintenance.schedules_empty')}
            description={t('maintenance.schedules_empty_hint')}
            icon={<CalendarDays aria-hidden="true" />}
            action={
              canManageOperations ? (
                <Button onClick={() => open(null)}>{t('maintenance.new_schedule')}</Button>
              ) : undefined
            }
          />
        ) : (
          <DataPanel
            title={t('maintenance.schedules')}
            description={t('maintenance.schedules_hint')}
            count={schedules.data.length}
            flush
            actions={
              canManageOperations ? (
                <Button onClick={() => open(null)}>
                  <Plus className="size-4" aria-hidden="true" />
                  {t('maintenance.new_schedule')}
                </Button>
              ) : undefined
            }
          >
            <div {...scrollRegionProps('Tabel jadwal perawatan')}>
              <table className="sp-table sp-table--stack">
                <thead>
                  <tr>
                    <th scope="col">{t('maintenance.title_label')}</th>
                    <th scope="col">{t('maintenance.facility')}</th>
                    <th scope="col">{t('maintenance.interval')}</th>
                    <th scope="col">{t('maintenance.next_due')}</th>
                    <th scope="col">{t('maintenance.vendor')}</th>
                    <th scope="col">{t('maintenance.schedule_state')}</th>
                    {canManageOperations && <th scope="col">{t('facilities.actions')}</th>}
                  </tr>
                </thead>
                <tbody>
                  {schedules.data.map((item) => (
                    <tr key={item.id}>
                      <td data-label={t('maintenance.title_label')} className="font-semibold">
                        {item.title}
                      </td>
                      <td data-label={t('maintenance.facility')}>{item.facilities?.name ?? '-'}</td>
                      <td data-label={t('maintenance.interval')}>
                        {t(`maintenance.intervals.${item.interval}`)}
                      </td>
                      <td data-label={t('maintenance.next_due')}>
                        {formatDate(item.next_due_date)}
                      </td>
                      <td data-label={t('maintenance.vendor')}>{item.vendors?.name ?? '-'}</td>
                      <td data-label={t('maintenance.schedule_state')}>
                        {t(item.is_active ? 'maintenance.schedule_on' : 'maintenance.schedule_off')}
                      </td>
                      {canManageOperations && (
                        <td data-label={t('facilities.actions')}>
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={t('maintenance.edit_schedule_named', { name: item.title })}
                            onClick={() => open(item)}
                          >
                            {t('common.edit')}
                          </Button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </DataPanel>
        ))}
      {editor && (
        <ScheduleDialog
          key={editor.schedule?.id ?? 'new'}
          schedule={editor.schedule}
          saving={save.isPending}
          error={save.error}
          onSave={(draft) => save.mutate(draft)}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  );
}
