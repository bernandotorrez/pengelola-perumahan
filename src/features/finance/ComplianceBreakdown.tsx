import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { ComplianceDashboardData } from './api';

type Row = { id: string; name: string } & Pick<
  ComplianceDashboardData['per_rt'][number],
  'billable_units' | 'paid_units' | 'unpaid_units' | 'pending_units' | 'compliance_percent'
>;

export function ComplianceBreakdown({ title, rows }: { title: string; rows: Row[] }) {
  const { t } = useTranslation();
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent
        className="focus-ring overflow-x-auto"
        tabIndex={0}
        role="region"
        aria-label={title}
      >
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-divider text-text-muted">
              {['area', 'units', 'paid', 'unpaid', 'pending', 'rate'].map((label) => (
                <th key={label} scope="col" className="p-2">
                  {t(`compliance.${label}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="num border-b border-divider last:border-b-0">
                <th scope="row" className="p-2 text-left">
                  {row.name}
                </th>
                <td className="p-2">{row.billable_units}</td>
                <td className="p-2">{row.paid_units}</td>
                <td className="p-2">{row.unpaid_units}</td>
                <td className="p-2">{row.pending_units}</td>
                <td className="p-2">{row.compliance_percent}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
