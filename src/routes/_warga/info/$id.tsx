import { createFileRoute } from '@tanstack/react-router';
import { AnnouncementDetailPage } from '@/features/announcements/AnnouncementDetailPage';

function InfoDetailRoute() {
  const { id } = Route.useParams();
  return <AnnouncementDetailPage announcementId={id} />;
}

export const Route = createFileRoute('/_warga/info/$id')({
  component: InfoDetailRoute,
});
