import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/menunggu-verifikasi')({
  component: () => <PlaceholderPage title="Menunggu Verifikasi" />,
});
