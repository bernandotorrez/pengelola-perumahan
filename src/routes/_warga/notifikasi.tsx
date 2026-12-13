import { createFileRoute } from '@tanstack/react-router';
import { sharedMenuRouteOptions } from '@/components/layout/sharedMenuSearch';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';

export const Route = createFileRoute('/_warga/notifikasi')({
  ...sharedMenuRouteOptions,
  component: NotificationsPage,
});
