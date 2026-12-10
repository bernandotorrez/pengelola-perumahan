import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_warga/lapor/$id')({
  component: () => <PlaceholderPage title="Detail Laporan" backTo="/lapor" />,
});
