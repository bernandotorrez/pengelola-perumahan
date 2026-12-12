import { createFileRoute } from '@tanstack/react-router';
import { ManageReportActions } from '@/features/reports/ManageReportActions';
import { ReportDetailPage } from '@/features/reports/ReportDetailPage';

export const Route = createFileRoute('/_admin/admin/laporan/$id')({
  component: function AdminReportDetail() {
    const { id } = Route.useParams();
    return (
      <ReportDetailPage
        id={id}
        staff
        actions={(report, estateId) => (
          <ManageReportActions
            key={`${report.id}:${report.status}`}
            report={report}
            estateId={estateId}
          />
        )}
      />
    );
  },
});
