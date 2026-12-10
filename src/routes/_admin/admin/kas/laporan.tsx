import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_admin/admin/kas/laporan')({
  component: () => <PlaceholderPage title="Laporan Keuangan" backTo="/admin/kas" />,
});
