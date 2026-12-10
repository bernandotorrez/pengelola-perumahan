import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_security/security/jadwal')({
  component: () => <PlaceholderPage title="Jadwal Jaga" backTo="/security" />,
});
