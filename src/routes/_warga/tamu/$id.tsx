import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_warga/tamu/$id')({
  component: () => <PlaceholderPage title="Detail Tamu" backTo="/tamu" />,
});
