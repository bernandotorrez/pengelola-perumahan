import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_admin/admin/umkm')({
  component: () => <PlaceholderPage title="Moderasi UMKM" />,
});
