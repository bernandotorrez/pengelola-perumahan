import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/layout/PageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SchedulesPanel } from './SchedulesPanel';
import { TicketsPanel } from './TicketsPanel';

export function AdminMaintenancePage() {
  const { t } = useTranslation();
  return (
    <div className="space-y-5">
      <PageHeader title={t('maintenance.title')} subtitle={t('maintenance.subtitle')} />
      <Tabs defaultValue="tickets">
        <TabsList aria-label={t('maintenance.title')}>
          <TabsTrigger value="tickets">{t('maintenance.tickets')}</TabsTrigger>
          <TabsTrigger value="schedules">{t('maintenance.schedules')}</TabsTrigger>
        </TabsList>
        <TabsContent value="tickets"><TicketsPanel /></TabsContent>
        <TabsContent value="schedules"><SchedulesPanel /></TabsContent>
      </Tabs>
    </div>
  );
}
