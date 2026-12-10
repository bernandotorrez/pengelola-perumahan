import { createFileRoute } from '@tanstack/react-router';
import { ResidentDirectoryPage } from '@/features/residents/ResidentDirectoryPage';

export const Route = createFileRoute('/_admin/admin/warga/')({
  component: ResidentDirectoryPage,
});
