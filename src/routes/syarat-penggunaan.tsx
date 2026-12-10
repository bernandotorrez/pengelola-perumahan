import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/syarat-penggunaan')({
  component: () => <PlaceholderPage title="Syarat Penggunaan" />,
});
