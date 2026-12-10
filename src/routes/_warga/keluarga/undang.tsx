import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_warga/keluarga/undang')({
  component: () => <PlaceholderPage title="Undang Anggota Keluarga" backTo="/keluarga" />,
});
