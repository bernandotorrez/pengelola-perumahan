import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_admin/admin/tamu')({
  component: () => <PlaceholderPage title="Log Tamu" />,
});
