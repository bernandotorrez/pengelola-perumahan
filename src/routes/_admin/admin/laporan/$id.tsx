import { createFileRoute } from '@tanstack/react-router';
import { ReportTicketActions } from '@/features/maintenance/ReportTicketActions';
import { ReportDetailPage } from '@/features/reports/ReportDetailPage';

export const Route = createFileRoute('/_admin/admin/laporan/$id')({
  component: function AdminReportDetail() {
    const { id } = Route.useParams();
    return (
      <ReportDetailPage
        id={id}
        staff
        actions={(report, estateId) => (
          <ReportTicketActions
            key={`${report.id}:${report.status}`}
            report={report}
            estateId={estateId}
          />
        )}
      />
    );
  },
});
