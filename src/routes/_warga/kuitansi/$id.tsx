import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_warga/kuitansi/$id')({
  component: () => <PlaceholderPage title="Kuitansi Digital" backTo="/tagihan/riwayat" />,
});
