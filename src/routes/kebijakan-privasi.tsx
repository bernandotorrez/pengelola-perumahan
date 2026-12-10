import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/kebijakan-privasi')({
  component: () => <PlaceholderPage title="Kebijakan Privasi" />,
});
