import { createFileRoute } from '@tanstack/react-router';
import { ReportDetailPage } from '@/features/reports/ReportDetailPage';

export const Route = createFileRoute('/_warga/lapor/$id')({
  component: function ResidentReportDetail() {
    const { id } = Route.useParams();
    return <ReportDetailPage id={id} />;
  },
});
