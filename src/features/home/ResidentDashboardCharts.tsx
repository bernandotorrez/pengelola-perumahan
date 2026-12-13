// Loaded lazily from ResidentHomePage so recharts stays out of the initial bundle.
import { Link } from '@tanstack/react-router';
import { id as idLocale } from 'date-fns/locale/id';
import { formatInTimeZone } from 'date-fns-tz';
import { useTranslation } from 'react-i18next';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartCard, CHART_COLORS } from '@/components/dashboard/ChartCard';
import { Money } from '@/components/common/Money';
import { Button } from '@/components/ui/button';
import { formatPeriod, formatRupiah } from '@/lib/format';
import {
  totalBillSeries,
  type BillMonthPoint,
  type CashMonthPoint,
  type CashSnapshot,
} from './residentDashboardApi';

const AXIS_TICK = { fontSize: 14, fill: 'var(--wk-text-muted)' } as const;
const compactRupiah = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 });
const shortMonth = (period: string) =>
  formatInTimeZone(new Date(`${period}T12:00:00Z`), 'Asia/Jakarta', 'MMM', { locale: idLocale });

/** Fill patterns so a series is told apart by texture as well as colour (docs/03 §2.5). */
function Patterns({ children }: { children: React.ReactNode }) {
  return (
    <svg width="0" height="0" aria-hidden="true" focusable="false" className="absolute">
      <defs>{children}</defs>
    </svg>
  );
}

function StripePattern({ id, color }: { id: string; color: string }) {
  return (
    <pattern id={id} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <rect width="8" height="8" style={{ fill: color }} />
      <rect width="3" height="8" fill="#ffffff" fillOpacity="0.6" />
    </pattern>
  );
}

function DotPattern({ id, color }: { id: string; color: string }) {
  return (
    <pattern id={id} width="7" height="7" patternUnits="userSpaceOnUse">
      <rect width="7" height="7" style={{ fill: color }} />
      <circle cx="3.5" cy="3.5" r="1.6" fill="#ffffff" fillOpacity="0.7" />
    </pattern>
  );
}

function LegendItem({ label, fill }: { label: string; fill: string }) {
  return (
    <li className="flex items-center gap-2">
      <svg width="18" height="18" aria-hidden="true" focusable="false">
        <rect width="18" height="18" rx="3" style={{ fill }} stroke="var(--wk-divider)" />
      </svg>
      <span>{label}</span>
    </li>
  );
}

function LegendList({ items }: { items: Array<{ label: string; fill: string }> }) {
  return (
    <ul className="mt-2 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm text-text">
      {items.map((item) => (
        <LegendItem key={item.label} {...item} />
      ))}
    </ul>
  );
}

const PATTERN = {
  billPending: 'sp-pat-bill-pending',
  billUnpaid: 'sp-pat-bill-unpaid',
  cashOut: 'sp-pat-cash-out',
} as const;

export function BillHistoryChart({ series }: { series: BillMonthPoint[] }) {
  const { t } = useTranslation();
  const totals = totalBillSeries(series);
  const isEmpty = totals.paid + totals.pending + totals.unpaid === 0;
  const names = {
    paid: t('residentHome.charts.bills.paid'),
    pending: t('residentHome.charts.bills.pending'),
    unpaid: t('residentHome.charts.bills.unpaid'),
  };
  const data = series.map((point) => ({ ...point, label: shortMonth(point.period) }));
  const legend = [
    { label: names.paid, fill: CHART_COLORS[0] },
    { label: names.pending, fill: `url(#${PATTERN.billPending})` },
    { label: names.unpaid, fill: `url(#${PATTERN.billUnpaid})` },
  ];

  return (
    <ChartCard
      title={t('residentHome.charts.bills.title')}
      summary={t('residentHome.charts.bills.summary', totals)}
      isEmpty={isEmpty}
      emptyMessage={t('residentHome.charts.bills.empty')}
      tableLabel={t('residentHome.charts.bills.table')}
      chartHeight={280}
      actions={
        <Button asChild size="sm" variant="ghost" className="min-h-11">
          <Link to="/tagihan/riwayat">{t('residentHome.charts.bills.action')}</Link>
        </Button>
      }
      chart={
        <>
          <Patterns>
            <StripePattern id={PATTERN.billPending} color={CHART_COLORS[2]} />
            <DotPattern id={PATTERN.billUnpaid} color={CHART_COLORS[1]} />
          </Patterns>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -12 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--wk-divider)" />
              <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} />
              <YAxis allowDecimals={false} tick={AXIS_TICK} width={40} />
              <Tooltip
                labelFormatter={(_, payload) => {
                  const period = (payload?.[0]?.payload as BillMonthPoint | undefined)?.period;
                  return period ? formatPeriod(period) : '';
                }}
                contentStyle={{ fontSize: 14 }}
              />
              <Legend content={<LegendList items={legend} />} />
              <Bar dataKey="paid" name={names.paid} stackId="bills" fill={CHART_COLORS[0]} isAnimationActive={false} />
              <Bar
                dataKey="pending"
                name={names.pending}
                stackId="bills"
                fill={`url(#${PATTERN.billPending})`}
                stroke={CHART_COLORS[2]}
                isAnimationActive={false}
              />
              <Bar
                dataKey="unpaid"
                name={names.unpaid}
                stackId="bills"
                fill={`url(#${PATTERN.billUnpaid})`}
                stroke={CHART_COLORS[1]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </>
      }
      table={
        <table className="sp-table">
          <thead>
            <tr>
              <th scope="col">{t('residentHome.charts.bills.month')}</th>
              <th scope="col">{names.paid}</th>
              <th scope="col">{names.pending}</th>
              <th scope="col">{names.unpaid}</th>
            </tr>
          </thead>
          <tbody>
            {series.map((point) => (
              <tr key={point.period} className="border-b border-divider last:border-b-0">
                <th scope="row" className="font-medium">
                  {formatPeriod(point.period)}
                </th>
                <td className="num">{point.paid}</td>
                <td className="num">{point.pending}</td>
                <td className="num">{point.unpaid}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    />
  );
}

export function CashFlowChart({ snapshot }: { snapshot: CashSnapshot }) {
  const { t } = useTranslation();
  const isEmpty = snapshot.totalIn + snapshot.totalOut === 0;
  const names = {
    income: t('residentHome.charts.cash.income'),
    expense: t('residentHome.charts.cash.expense'),
  };
  const data = snapshot.series.map((point: CashMonthPoint) => ({
    ...point,
    label: shortMonth(point.period),
  }));
  const legend = [
    { label: names.income, fill: CHART_COLORS[0] },
    { label: names.expense, fill: `url(#${PATTERN.cashOut})` },
  ];

  return (
    <ChartCard
      title={t('residentHome.charts.cash.title')}
      summary={t('residentHome.charts.cash.summary', {
        balance: formatRupiah(snapshot.balance),
        income: formatRupiah(snapshot.totalIn),
        expense: formatRupiah(snapshot.totalOut),
      })}
      isEmpty={isEmpty}
      emptyMessage={t('residentHome.charts.cash.empty')}
      tableLabel={t('residentHome.charts.cash.table')}
      chartHeight={280}
      actions={
        <Button asChild size="sm" variant="ghost" className="min-h-11">
          <Link to="/kas">{t('residentHome.charts.cash.action')}</Link>
        </Button>
      }
      chart={
        <>
          <Patterns>
            <StripePattern id={PATTERN.cashOut} color={CHART_COLORS[1]} />
          </Patterns>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--wk-divider)" />
              <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} />
              <YAxis
                tick={AXIS_TICK}
                width={52}
                tickFormatter={(value: number) => compactRupiah.format(value)}
              />
              <Tooltip
                formatter={(value) => formatRupiah(Number(value ?? 0))}
                labelFormatter={(_, payload) => {
                  const period = (payload?.[0]?.payload as CashMonthPoint | undefined)?.period;
                  return period ? formatPeriod(period) : '';
                }}
                contentStyle={{ fontSize: 14 }}
              />
              <Legend content={<LegendList items={legend} />} />
              <Bar dataKey="income" name={names.income} fill={CHART_COLORS[0]} isAnimationActive={false} />
              <Bar
                dataKey="expense"
                name={names.expense}
                fill={`url(#${PATTERN.cashOut})`}
                stroke={CHART_COLORS[1]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </>
      }
      table={
        <table className="sp-table">
          <thead>
            <tr>
              <th scope="col">{t('residentHome.charts.cash.month')}</th>
              <th scope="col">{names.income}</th>
              <th scope="col">{names.expense}</th>
            </tr>
          </thead>
          <tbody>
            {snapshot.series.map((point) => (
              <tr key={point.period} className="border-b border-divider last:border-b-0">
                <th scope="row" className="font-medium">
                  {formatPeriod(point.period)}
                </th>
                <td className="num text-success-text">
                  <Money amount={point.income} />
                </td>
                <td className="num text-danger-text">
                  <Money amount={point.expense} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    />
  );
}
