import { createFileRoute } from '@tanstack/react-router';
import { AdminCommunityEventsPage } from '@/features/events/AdminCommunityEventsPage';

export const Route = createFileRoute('/_admin/admin/kegiatan')({
  component: AdminCommunityEventsPage,
});
