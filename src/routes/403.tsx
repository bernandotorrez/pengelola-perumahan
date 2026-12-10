import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/403')({
  component: () => <PlaceholderPage title="Akses Ditolak" />,
});
