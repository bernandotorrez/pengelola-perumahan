import { createFileRoute } from '@tanstack/react-router';
import { HouseholdVerifyPage } from '@/features/residents/HouseholdVerifyPage';

export const Route = createFileRoute('/_admin/admin/warga/verifikasi')({
  component: HouseholdVerifyPage,
});
