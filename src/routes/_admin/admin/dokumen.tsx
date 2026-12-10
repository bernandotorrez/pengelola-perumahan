import { createFileRoute } from '@tanstack/react-router';
import { AdminDocumentsPage } from '@/features/documents/AdminDocumentsPage';

export const Route = createFileRoute('/_admin/admin/dokumen')({
  component: AdminDocumentsPage,
});
