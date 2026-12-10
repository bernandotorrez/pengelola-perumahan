import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_warga/umkm/$id')({
  component: () => <PlaceholderPage title="Detail Usaha" backTo="/umkm" />,
});
