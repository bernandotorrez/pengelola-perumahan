import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_admin/admin/tagihan/tarif')({
  component: () => <PlaceholderPage title="Tarif IPL" backTo="/admin/tagihan" />,
});
