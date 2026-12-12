import { createFileRoute } from '@tanstack/react-router';
import { requireBusinessResident } from '@/features/umkm/access';
import { OwnerBusinessesPage } from '@/features/umkm/OwnerBusinessesPage';

export const Route = createFileRoute('/_warga/umkm/usaha-saya')({
  beforeLoad: requireBusinessResident,
  component: OwnerBusinessesPage,
});
