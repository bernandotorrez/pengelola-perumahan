import { createFileRoute } from '@tanstack/react-router';
import { StructurePage } from '@/features/structure/StructurePage';

export const Route = createFileRoute('/_admin/admin/struktur')({
  component: StructurePage,
});
