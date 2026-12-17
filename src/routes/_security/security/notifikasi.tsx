import { createFileRoute } from '@tanstack/react-router';
import { NotificationsPage } from '@/features/notifications/NotificationsPage';

export const Route = createFileRoute('/_security/security/notifikasi')({
  component: NotificationsPage,
});
