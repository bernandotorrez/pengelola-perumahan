import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_warga/akun/privasi')({
  component: () => <PlaceholderPage title="Privasi & Data" backTo="/akun" />,
});
