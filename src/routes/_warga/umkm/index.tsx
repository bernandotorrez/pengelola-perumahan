import { createFileRoute } from '@tanstack/react-router';
import { requireBusinessResident } from '@/features/umkm/access';
import { BusinessDirectoryPage } from '@/features/umkm/BusinessDirectoryPage';

export const Route = createFileRoute('/_warga/umkm/')({
  beforeLoad: requireBusinessResident,
  component: BusinessDirectoryPage,
});
