import { createFileRoute } from '@tanstack/react-router';
import { ResidentAnnouncementsPage } from '@/features/announcements/ResidentAnnouncementsPage';

export const Route = createFileRoute('/_warga/info/')({
  component: ResidentAnnouncementsPage,
});
