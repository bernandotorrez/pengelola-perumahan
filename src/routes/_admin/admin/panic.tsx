import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { z } from '@/lib/zod';
import { PageHeader } from '@/components/layout/PageHeader';
import { PanicHistoryList } from '@/features/panic-response/PanicIncidentList';
import { PanicIncidentPage } from '@/features/panic-response/PanicIncidentPage';
import { usePanicRealtime } from '@/features/panic-response/usePanicResponse';

export const Route = createFileRoute('/_admin/admin/panic')({
  validateSearch: (search): { incident?: string } => {
    const parsed = z.uuid().safeParse(search.incident);
    return parsed.success ? { incident: parsed.data } : {};
  },
  component: AdminPanicRoute,
});

function AdminPanicRoute() {
  const { incident } = Route.useSearch();
  return incident ? <PanicIncidentPage key={incident} id={incident} area="admin" /> : <AdminPanicHistory />;
}

function AdminPanicHistory() {
  const { t } = useTranslation();
  usePanicRealtime();
  return (
    <div className="space-y-4">
      <PageHeader title={t('panicResponder.history')} />
      <PanicHistoryList area="admin" />
    </div>
  );
}
