import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_security/security/tamu/baru')({
  component: () => <PlaceholderPage title="Catat Tamu Baru" backTo="/security/tamu" />,
});
