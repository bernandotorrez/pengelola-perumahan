import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_warga/lapor/baru')({
  component: () => <PlaceholderPage title="Buat Laporan" backTo="/lapor" />,
});
