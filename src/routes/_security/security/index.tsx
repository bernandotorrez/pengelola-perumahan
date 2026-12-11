import { createFileRoute } from '@tanstack/react-router';
import { SecurityHomePage } from '@/features/security-attendance/SecurityHomePage';

export const Route = createFileRoute('/_security/security/')({
  component: SecurityHomePage,
});
