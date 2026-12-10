import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/lupa-sandi')({
  component: () => <PlaceholderPage title="Lupa Kata Sandi" />,
});
