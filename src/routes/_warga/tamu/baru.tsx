import { createFileRoute } from '@tanstack/react-router';
import { NewVisitorPassPage } from '@/features/visitors/NewVisitorPassPage';

export const Route = createFileRoute('/_warga/tamu/baru')({
  component: NewVisitorPassPage,
});
