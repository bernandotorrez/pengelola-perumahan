import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/daftar/kode')({
  component: () => <PlaceholderPage title="Masukkan Kode Rumah" />,
});
