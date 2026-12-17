import { createFileRoute } from '@tanstack/react-router';
import { ApprovalMatrixPage } from '@/features/approvals/ApprovalMatrixPage';

export const Route = createFileRoute('/_admin/admin/pengaturan/persetujuan')({
  component: ApprovalMatrixPage,
});
