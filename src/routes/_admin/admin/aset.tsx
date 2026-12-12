import { createFileRoute } from '@tanstack/react-router';
import { AdminAssetsPage } from '@/features/assets/AdminAssetsPage';

export const Route = createFileRoute('/_admin/admin/aset')({
  component: AdminAssetsPage,
});
