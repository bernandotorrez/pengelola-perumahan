import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_security/security/tamu/')({
  component: () => <PlaceholderPage title="Tamu Security" backTo="/security" />,
});
