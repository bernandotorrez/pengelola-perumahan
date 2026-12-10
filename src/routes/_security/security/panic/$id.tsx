import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_security/security/panic/$id')({
  component: () => <PlaceholderPage title="Alarm Darurat" backTo="/security" />,
});
