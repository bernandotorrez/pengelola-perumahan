import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_admin/admin/kepatuhan')({
  component: () => <PlaceholderPage title="Kepatuhan Pembayaran" />,
});
