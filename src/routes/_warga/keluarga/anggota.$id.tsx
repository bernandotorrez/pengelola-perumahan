import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_warga/keluarga/anggota/$id')({
  component: () => <PlaceholderPage title="Detail Anggota Keluarga" backTo="/keluarga" />,
});
