import { createFileRoute } from '@tanstack/react-router';
import { AdminAnnouncementsPage } from '@/features/announcements/AdminAnnouncementsPage';

export const Route = createFileRoute('/_admin/admin/pengumuman')({
  component: AdminAnnouncementsPage,
});
