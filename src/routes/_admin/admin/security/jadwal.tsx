import { createFileRoute } from '@tanstack/react-router';
import { SecuritySchedulePage } from '@/features/security-shifts/SecuritySchedulePage';

export const Route = createFileRoute('/_admin/admin/security/jadwal')({
  component: SecuritySchedulePage,
});
