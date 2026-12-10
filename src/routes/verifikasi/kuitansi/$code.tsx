import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/verifikasi/kuitansi/$code')({
  component: () => <PlaceholderPage title="Verifikasi Kuitansi" />,
});
