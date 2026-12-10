import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/mfa-verifikasi')({
  component: () => <PlaceholderPage title="Verifikasi Dua Langkah" />,
});
