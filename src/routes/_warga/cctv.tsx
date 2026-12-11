import { createFileRoute } from '@tanstack/react-router';
import { CameraDirectoryPage } from '@/features/cctv/CameraDirectoryPage';

export const Route = createFileRoute('/_warga/cctv')({
  component: CameraDirectoryPage,
});
