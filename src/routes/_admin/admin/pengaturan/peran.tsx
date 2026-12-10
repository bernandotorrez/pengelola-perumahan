import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_admin/admin/pengaturan/peran')({
  component: () => <PlaceholderPage title="Manajemen Peran" backTo="/admin/pengaturan" />,
});
