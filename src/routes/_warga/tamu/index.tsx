import { createFileRoute } from '@tanstack/react-router';
import { VisitorPassListPage } from '@/features/visitors/VisitorPassListPage';

export const Route = createFileRoute('/_warga/tamu/')({
  component: VisitorPassListPage,
});
