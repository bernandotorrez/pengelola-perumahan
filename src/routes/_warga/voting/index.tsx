import { createFileRoute } from '@tanstack/react-router';
import { VotingListPage } from '@/features/voting/VotingListPage';

export const Route = createFileRoute('/_warga/voting/')({ component: VotingListPage });
