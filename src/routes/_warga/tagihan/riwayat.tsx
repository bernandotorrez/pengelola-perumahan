import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_warga/tagihan/riwayat')({
  component: () => <PlaceholderPage title="Riwayat Pembayaran" backTo="/tagihan" />,
});
