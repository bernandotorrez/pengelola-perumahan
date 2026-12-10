import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_warga/voting/$id')({
  component: () => <PlaceholderPage title="Detail Voting" backTo="/voting" />,
});
