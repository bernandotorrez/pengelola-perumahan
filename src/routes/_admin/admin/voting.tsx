import { createFileRoute } from '@tanstack/react-router';
import { AdminVotingPage } from '@/features/voting/admin/AdminVotingPage';

export const Route = createFileRoute('/_admin/admin/voting')({
  component: AdminVotingPage,
});
