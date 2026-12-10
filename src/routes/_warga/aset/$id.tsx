import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_warga/aset/$id')({
  component: () => <PlaceholderPage title="Detail Aset" backTo="/aset" />,
});
