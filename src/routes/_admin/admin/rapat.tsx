import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_admin/admin/rapat')({
  component: () => <PlaceholderPage title="Jadwal Rapat" />,
});
