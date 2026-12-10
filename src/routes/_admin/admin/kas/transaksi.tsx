import { createFileRoute } from '@tanstack/react-router';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';

export const Route = createFileRoute('/_admin/admin/kas/transaksi')({
  component: () => <PlaceholderPage title="Transaksi Kas" backTo="/admin/kas" />,
});
