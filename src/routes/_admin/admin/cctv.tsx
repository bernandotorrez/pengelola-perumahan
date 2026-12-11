import { createFileRoute } from '@tanstack/react-router';
import { AdminCamerasPage } from '@/features/cctv/AdminCamerasPage';

export const Route = createFileRoute('/_admin/admin/cctv')({
  component: AdminCamerasPage,
});
