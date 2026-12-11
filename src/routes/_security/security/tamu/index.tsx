import { createFileRoute } from '@tanstack/react-router';
import { InsideVisitorsPage } from '@/features/visitors/InsideVisitorsPage';

export const Route = createFileRoute('/_security/security/tamu/')({
  component: InsideVisitorsPage,
});
