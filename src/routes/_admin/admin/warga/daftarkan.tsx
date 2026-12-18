import { createFileRoute } from '@tanstack/react-router';
import { RegisterResidentPage } from '@/features/residents/registration/RegisterResidentPage';

export const Route = createFileRoute('/_admin/admin/warga/daftarkan')({
  component: RegisterResidentPage,
});
