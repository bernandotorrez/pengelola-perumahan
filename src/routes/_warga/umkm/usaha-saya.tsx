import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_warga/umkm/usaha-saya')({
  component: () => <PlaceholderPage title="Usaha Saya" backTo="/umkm" />,
});
