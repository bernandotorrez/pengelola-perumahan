import { createFileRoute } from '@tanstack/react-router';
import { VisitorGatePage } from '@/features/visitors/VisitorGatePage';

export const Route = createFileRoute('/_security/security/scan')({
  component: VisitorGatePage,
});
