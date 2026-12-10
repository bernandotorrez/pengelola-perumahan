import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_warga/tagihan/bayar')({
  component: () => <PlaceholderPage title="Bayar IPL" backTo="/tagihan" />,
});
