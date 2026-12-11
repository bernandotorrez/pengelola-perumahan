import { createFileRoute } from '@tanstack/react-router';
import { SecurityRosterPage } from '@/features/security-attendance/SecurityRosterPage';

export const Route = createFileRoute('/_security/security/jadwal')({
  component: SecurityRosterPage,
});
