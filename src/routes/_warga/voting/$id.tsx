import { createFileRoute } from '@tanstack/react-router';
import { VotingDetailPage } from '@/features/voting/VotingDetailPage';

export const Route = createFileRoute('/_warga/voting/$id')({
  component: function ResidentPollDetail() {
    const { id } = Route.useParams();
    return <VotingDetailPage key={id} id={id} />;
  },
});
