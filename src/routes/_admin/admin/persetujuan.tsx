import { createFileRoute } from '@tanstack/react-router';
import { ApprovalQueuePage } from '@/features/approvals/ApprovalQueuePage';

export const Route = createFileRoute('/_admin/admin/persetujuan')({
  component: ApprovalQueuePage,
});
