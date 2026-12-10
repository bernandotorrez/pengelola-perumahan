import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_warga/akun/keamanan/')({
  component: () => <PlaceholderPage title="Keamanan Akun" backTo="/akun" />,
});
