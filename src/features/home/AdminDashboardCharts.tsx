// Loaded lazily from AdminHomePage so recharts stays out of the initial bundle.
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Money } from '@/components/common/Money';
import { ChartCard, CHART_COLORS } from '@/components/dashboard/ChartCard';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import type { ComplianceDashboardData, ResidentCashSummary } from '@/features/finance/api';
import type { PopulationStatsPayload } from '@/features/residents/PopulationStatsPage';
import { formatPeriod, formatRupiah } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  ageGroupRows,
  billStatusSegments,
  cashFlowPoints,
  complianceTrendPoints,
  formatCompactRupiah,
  populationRtRows,
  REPORT_STATUSES,
  TICKET_STATUSES,
  topArrearsBlocks,
  totalCashBalance,
  type AdminSummary,
  type ChartId,
} from './adminDashboardModel';

const AXIS_TICK = { fontSize: 14, fill: 'var(--wk-text-muted)' } as const;
const GRID_STROKE = 'var(--wk-divider)';
const TOOLTIP_STYLE = {
  fontSize: 14,
  background: 'var(--wk-surface)',
  border: '1px solid var(--wk-divider)',
  color: 'var(--wk-text)',
} as const;

const [GREEN, TERRACOTTA, BLUE, AMBER, PURPLE, GREY] = CHART_COLORS;

export interface ChartQuery<T> {
  data: T | undefined;
  isPending: boolean;
  isError: boolean;
  refetch: () => unknown;
}

interface AdminDashboardChartsProps {
  charts: ChartId[];
  compliance: ChartQuery<ComplianceDashboardData>;
  cash: ChartQuery<ResidentCashSummary>;
  population: ChartQuery<PopulationStatsPayload>;
  summary: ChartQuery<AdminSummary>;
}

/* ---------- shared pieces ---------- */

const PATTERNS = {
  collected: 'sp-adm-pat-collected',
  cashOut: 'sp-adm-pat-cash-out',
  pending: 'sp-adm-pat-pending',
  unpaid: 'sp-adm-pat-unpaid',
  units: 'sp-adm-pat-units',
} as const;

/** Fill patterns so a series is told apart by texture as well as colour (docs/03 §2.5). */
function Patterns() {
  return (
    <svg width="0" height="0" aria-hidden="true" focusable="false" className="absolute">
      <defs>
        {[
          [PATTERNS.collected, BLUE],
          [PATTERNS.cashOut, TERRACOTTA],
          [PATTERNS.pending, AMBER],
          [PATTERNS.units, GREY],
        ].map(([id, color]) => (
          <pattern
            key={id}
            id={id}
            width="8"
            height="8"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="8" height="8" style={{ fill: color }} />
            <rect width="3" height="8" fill="#ffffff" fillOpacity="0.6" />
          </pattern>
        ))}
        <pattern id={PATTERNS.unpaid} width="7" height="7" patternUnits="userSpaceOnUse">
          <rect width="7" height="7" style={{ fill: TERRACOTTA }} />
          <circle cx="3.5" cy="3.5" r="1.6" fill="#ffffff" fillOpacity="0.7" />
        </pattern>
      </defs>
    </svg>
  );
}

/**
 * A number on a small surface-coloured chip. Labels drawn straight on a striped or coloured fill cannot
 * reach 4.5:1 contrast, so the chip carries the number instead (docs/03 §9).
 */
function ValueChip({ cx, cy, value }: { cx: number; cy: number; value: unknown }) {
  const text = String(value);
  const width = text.length * 9 + 14;
  return (
    <g>
      <rect
        x={cx - width / 2}
        y={cy - 12}
        width={width}
        height={24}
        rx={7}
        fill="var(--wk-surface)"
        stroke="var(--wk-divider)"
      />
      <text
        x={cx}
        y={cy}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={14}
        fontWeight={700}
        fill="var(--wk-text)"
      >
        {text}
      </text>
    </g>
  );
}

function LegendList({ items }: { items: Array<{ label: string; fill: string }> }) {
  return (
    <ul className="mt-2 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm text-text">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-2">
          <svg width="18" height="18" aria-hidden="true" focusable="false">
            <rect width="18" height="18" rx="3" style={{ fill: item.fill }} stroke="var(--wk-divider)" />
          </svg>
          <span>{item.label}</span>
        </li>
      ))}
    </ul>
  );
}

function DataTable({
  columns,
  rows,
}: {
  columns: string[];
  rows: Array<{ key: string; cells: ReactNode[] }>;
}) {
  return (
    <table className="sp-table">
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column} scope="col">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.key}>
            {row.cells.map((cell, index) => (
              <td key={columns[index] ?? index} className={index > 0 ? 'num' : undefined}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Loading, failure (with a retry button) and "not for this role" for one chart card. */
function ChartSlot<T>({
  title,
  query,
  children,
}: {
  title: string;
  query: ChartQuery<T>;
  children: (data: T) => ReactNode;
}) {
  const { t } = useTranslation();
  if (query.isPending) {
    return (
      <div className="rounded-2xl border border-divider bg-surface p-4 shadow-sm sm:p-5">
        <h3 className="text-base font-bold text-text">{title}</h3>
        <p role="status" className="sr-only">
          {t('common.loading')}
        </p>
        <Skeleton className="mt-4 h-[220px] w-full" />
      </div>
    );
  }
  if (query.isError || query.data === undefined) {
    return (
      <div className="space-y-3 rounded-2xl border border-divider bg-surface p-4 shadow-sm sm:p-5">
        <h3 className="text-base font-bold text-text">{title}</h3>
        <p className="text-sm text-text-muted">{t('adminHome.charts.error')}</p>
        <Button variant="outline" onClick={() => void query.refetch()}>
          {t('common.retry')}
        </Button>
      </div>
    );
  }
  return <>{children(query.data)}</>;
}

interface BarRow {
  key: string;
  label: string;
  value: number;
  fill: string;
}

/** One horizontal bar per category with its value written at the end of the bar. */
function HorizontalBars({ rows, valueName }: { rows: BarRow[]; valueName: string }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={rows}
        layout="vertical"
        margin={{ top: 4, right: 36, bottom: 4, left: 4 }}
        accessibilityLayer={false}
      >
        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GRID_STROKE} />
        <XAxis type="number" allowDecimals={false} tick={AXIS_TICK} />
        <YAxis type="category" dataKey="label" width={124} tick={AXIS_TICK} tickLine={false} />
        <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'var(--wk-surface-subtle)' }} />
        <Bar dataKey="value" name={valueName} isAnimationActive={false} maxBarSize={32}>
          {rows.map((row) => (
            <Cell key={row.key} fill={row.fill} />
          ))}
          <LabelList dataKey="value" position="right" fill="var(--wk-text)" fontSize={14} fontWeight={600} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/* ---------- finance ---------- */

function ComplianceTrendChart({ data }: { data: ComplianceDashboardData }) {
  const { t } = useTranslation();
  const points = complianceTrendPoints(data.trend_12m);
  const first = points[0];
  const last = points.at(-1);
  const isEmpty = data.trend_12m.every((row) => row.billable_units === 0);
  const lastIndex = points.length - 1;
  return (
    <ChartCard
      title={t('adminHome.charts.trend.title')}
      summary={
        first && last
          ? t('adminHome.charts.trend.summary', {
              from: first.compliance,
              fromLabel: first.label,
              to: last.compliance,
              toLabel: last.label,
              amount: formatRupiah(last.collected),
            })
          : ''
      }
      isEmpty={isEmpty}
      emptyMessage={t('adminHome.charts.empty')}
      tableLabel={t('adminHome.charts.trend.table')}
      chartHeight={300}
      chart={
        <>
          <Patterns />
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={points}
              margin={{ top: 16, right: 4, bottom: 0, left: 0 }}
              accessibilityLayer={false}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID_STROKE} />
              <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} interval="preserveStartEnd" minTickGap={12} />
              <YAxis
                yAxisId="rate"
                domain={[0, 100]}
                width={60}
                tick={AXIS_TICK}
                tickFormatter={(value: number) => `${value}%`}
                label={{
                  value: t('adminHome.charts.trend.axisRate'),
                  angle: -90,
                  position: 'insideLeft',
                  style: { fill: 'var(--wk-text-muted)', fontSize: 14, textAnchor: 'middle' },
                }}
              />
              <YAxis
                yAxisId="money"
                orientation="right"
                width={64}
                tick={AXIS_TICK}
                tickFormatter={(value: number) => formatCompactRupiah(value)}
              />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                formatter={(value, name) =>
                  name === t('adminHome.charts.trend.collected')
                    ? formatRupiah(Number(value))
                    : `${Number(value)}%`
                }
              />
              <Legend
                content={
                  <LegendList
                    items={[
                      { label: t('adminHome.charts.trend.collected'), fill: `url(#${PATTERNS.collected})` },
                      { label: t('adminHome.charts.trend.rate'), fill: GREEN },
                    ]}
                  />
                }
              />
              <Bar
                yAxisId="money"
                dataKey="collected"
                name={t('adminHome.charts.trend.collected')}
                fill={`url(#${PATTERNS.collected})`}
                stroke={BLUE}
                isAnimationActive={false}
              />
              <Line
                yAxisId="rate"
                type="monotone"
                dataKey="compliance"
                name={t('adminHome.charts.trend.rate')}
                stroke={GREEN}
                strokeWidth={3}
                dot={{ r: 4, fill: GREEN, stroke: 'var(--wk-surface)', strokeWidth: 1 }}
                isAnimationActive={false}
                label={(props: { x?: number | string; y?: number | string; index?: number; value?: unknown }) =>
                  props.index === lastIndex ? (
                    <text
                      key="last"
                      x={Number(props.x)}
                      y={Number(props.y) - 10}
                      textAnchor="end"
                      fontSize={14}
                      fontWeight={700}
                      fill="var(--wk-text)"
                    >
                      {`${props.value}%`}
                    </text>
                  ) : (
                    <g key={props.index} />
                  )
                }
              />
            </ComposedChart>
          </ResponsiveContainer>
        </>
      }
      table={
        <DataTable
          columns={[
            t('adminHome.charts.trend.colMonth'),
            t('adminHome.charts.trend.colUnits'),
            t('adminHome.charts.trend.colRate'),
            t('adminHome.charts.trend.colCollected'),
          ]}
          rows={data.trend_12m.map((row) => ({
            key: row.period,
            cells: [
              formatPeriod(row.period),
              `${row.paid_units} / ${row.billable_units}`,
              `${row.compliance_percent}%`,
              <Money key="m" amount={row.collected_amount} />,
            ],
          }))}
        />
      }
    />
  );
}

function BillStatusChart({ data }: { data: ComplianceDashboardData }) {
  const { t } = useTranslation();
  const segments = billStatusSegments(data.kpi);
  const total = segments.reduce((sum, segment) => sum + segment.count, 0);
  const names = {
    paid: t('adminHome.charts.bills.paid'),
    pending: t('adminHome.charts.bills.pending'),
    unpaid: t('adminHome.charts.bills.unpaid'),
  };
  const row = {
    name: t('adminHome.charts.bills.axis'),
    paid: data.kpi.paid_units,
    pending: data.kpi.pending_units,
    unpaid: data.kpi.unpaid_units,
  };
  const fills = { paid: GREEN, pending: `url(#${PATTERNS.pending})`, unpaid: `url(#${PATTERNS.unpaid})` };
  return (
    <ChartCard
      title={t('adminHome.charts.bills.title')}
      summary={t('adminHome.charts.bills.summary', {
        paid: data.kpi.paid_units,
        total,
        pending: data.kpi.pending_units,
        unpaid: data.kpi.unpaid_units,
      })}
      isEmpty={total === 0}
      emptyMessage={t('adminHome.charts.empty')}
      tableLabel={t('adminHome.charts.bills.table')}
      chartHeight={180}
      chart={
        <>
          <Patterns />
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={[row]}
              layout="vertical"
              margin={{ top: 8, right: 8, bottom: 0, left: 8 }}
              accessibilityLayer={false}
            >
              <XAxis type="number" domain={[0, total]} allowDecimals={false} tick={AXIS_TICK} />
              <YAxis type="category" dataKey="name" hide />
              <Tooltip contentStyle={TOOLTIP_STYLE} cursor={false} />
              <Legend
                content={
                  <LegendList
                    items={[
                      { label: names.paid, fill: GREEN },
                      { label: names.pending, fill: fills.pending },
                      { label: names.unpaid, fill: fills.unpaid },
                    ]}
                  />
                }
              />
              {(['paid', 'pending', 'unpaid'] as const).map((key) => (
                <Bar
                  key={key}
                  dataKey={key}
                  name={names[key]}
                  stackId="bills"
                  fill={fills[key]}
                  stroke={key === 'paid' ? GREEN : key === 'pending' ? AMBER : TERRACOTTA}
                  isAnimationActive={false}
                  maxBarSize={56}
                >
                  <LabelList
                    dataKey={key}
                    content={(props) => {
                      const width = Number(props.width);
                      return Number(props.value) > 0 && width >= 30 ? (
                        <ValueChip
                          key={String(props.index)}
                          cx={Number(props.x) + width / 2}
                          cy={Number(props.y) + Number(props.height) / 2}
                          value={props.value}
                        />
                      ) : null;
                    }}
                  />
                </Bar>
              ))}
            </BarChart>
          </ResponsiveContainer>
        </>
      }
      table={
        <DataTable
          columns={[
            t('adminHome.charts.bills.colStatus'),
            t('adminHome.charts.bills.colUnits'),
            t('adminHome.charts.bills.colShare'),
          ]}
          rows={segments.map((segment) => ({
            key: segment.key,
            cells: [
              names[segment.key],
              segment.count,
              total > 0 ? `${Math.round((segment.count * 100) / total)}%` : '0%',
            ],
          }))}
        />
      }
    />
  );
}

function TopArrearsChart({ data }: { data: ComplianceDashboardData }) {
  const { t } = useTranslation();
  const rows = topArrearsBlocks(data.per_block);
  const label = (block: string, rt: number) =>
    t('adminHome.charts.arrears.label', { block, rt: String(rt).padStart(2, '0') });
  return (
    <ChartCard
      title={t('adminHome.charts.arrears.title')}
      summary={
        rows[0]
          ? t('adminHome.charts.arrears.summary', {
              block: rows[0].block,
              count: rows[0].openUnits,
              blocks: rows.length,
            })
          : t('adminHome.charts.arrears.summaryNone')
      }
      isEmpty={rows.length === 0}
      emptyMessage={t('adminHome.charts.arrears.empty')}
      tableLabel={t('adminHome.charts.arrears.table')}
      chartHeight={Math.max(180, rows.length * 48 + 40)}
      chart={
        <HorizontalBars
          valueName={t('adminHome.charts.arrears.value')}
          rows={rows.map((row) => ({
            key: row.blockId,
            label: label(row.block, row.rt),
            value: row.openUnits,
            fill: TERRACOTTA,
          }))}
        />
      }
      table={
        <DataTable
          columns={[
            t('adminHome.charts.arrears.colBlock'),
            t('adminHome.charts.arrears.colOpen'),
            t('adminHome.charts.arrears.colBillable'),
          ]}
          rows={rows.map((row) => ({
            key: row.blockId,
            cells: [label(row.block, row.rt), row.openUnits, row.billableUnits],
          }))}
        />
      }
    />
  );
}

function CashFlowChart({ data }: { data: ResidentCashSummary }) {
  const { t } = useTranslation();
  const points = cashFlowPoints(data.monthly_trend, 6);
  const totalIn = points.reduce((sum, point) => sum + point.totalIn, 0);
  const totalOut = points.reduce((sum, point) => sum + point.totalOut, 0);
  const names = { in: t('adminHome.charts.cash.in'), out: t('adminHome.charts.cash.out') };
  return (
    <ChartCard
      title={t('adminHome.charts.cash.title')}
      summary={t('adminHome.charts.cash.summary', {
        months: points.length,
        incoming: formatRupiah(totalIn),
        outgoing: formatRupiah(totalOut),
        balance: formatRupiah(totalCashBalance(data.balances)),
      })}
      isEmpty={totalIn + totalOut === 0}
      emptyMessage={t('adminHome.charts.empty')}
      tableLabel={t('adminHome.charts.cash.table')}
      chartHeight={280}
      chart={
        <>
          <Patterns />
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={points}
              margin={{ top: 8, right: 4, bottom: 0, left: 0 }}
              accessibilityLayer={false}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID_STROKE} />
              <XAxis dataKey="label" tick={AXIS_TICK} tickLine={false} />
              <YAxis
                width={68}
                tick={AXIS_TICK}
                tickFormatter={(value: number) => formatCompactRupiah(value)}
              />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                formatter={(value) => formatRupiah(Number(value))}
                cursor={{ fill: 'var(--wk-surface-subtle)' }}
              />
              <Legend
                content={
                  <LegendList
                    items={[
                      { label: names.in, fill: GREEN },
                      { label: names.out, fill: `url(#${PATTERNS.cashOut})` },
                    ]}
                  />
                }
              />
              <Bar dataKey="totalIn" name={names.in} fill={GREEN} isAnimationActive={false} />
              <Bar
                dataKey="totalOut"
                name={names.out}
                fill={`url(#${PATTERNS.cashOut})`}
                stroke={TERRACOTTA}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </>
      }
      table={
        <DataTable
          columns={[
            t('adminHome.charts.cash.colMonth'),
            t('adminHome.charts.cash.colIn'),
            t('adminHome.charts.cash.colOut'),
          ]}
          rows={points.map((point) => ({
            key: point.period,
            cells: [
              formatPeriod(point.period),
              <Money key="in" amount={point.totalIn} />,
              <Money key="out" amount={point.totalOut} />,
            ],
          }))}
        />
      }
    />
  );
}

/* ---------- population ---------- */

function PopulationRtChart({ data }: { data: PopulationStatsPayload }) {
  const { t } = useTranslation();
  const rows = populationRtRows(data);
  // A single RT (ketua_rt) has nothing to compare; the age chart covers it.
  if (rows.length < 2) return null;
  const rtName = (row: { rt: number; name: string }) =>
    row.name || t('adminHome.charts.populationRt.rt', { rt: String(row.rt).padStart(2, '0') });
  const names = {
    residents: t('adminHome.charts.populationRt.residents'),
    units: t('adminHome.charts.populationRt.units'),
  };
  const top = [...rows].sort((a, b) => b.residents - a.residents)[0];
  const chartData = rows.map((row) => ({ ...row, label: rtName(row) }));
  return (
    <ChartCard
      title={t('adminHome.charts.populationRt.title')}
      summary={t('adminHome.charts.populationRt.summary', {
        total: data.total_active_residents,
        units: data.total_units,
        rt: top ? rtName(top) : '',
        count: top?.residents ?? 0,
      })}
      isEmpty={data.total_units === 0}
      emptyMessage={t('adminHome.charts.empty')}
      tableLabel={t('adminHome.charts.populationRt.table')}
      chartHeight={Math.max(240, rows.length * 64 + 60)}
      chart={
        <>
          <Patterns />
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              layout="vertical"
              margin={{ top: 4, right: 40, bottom: 4, left: 4 }}
              accessibilityLayer={false}
            >
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={GRID_STROKE} />
              <XAxis type="number" allowDecimals={false} tick={AXIS_TICK} />
              <YAxis type="category" dataKey="label" width={72} tick={AXIS_TICK} tickLine={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ fill: 'var(--wk-surface-subtle)' }} />
              <Legend
                content={
                  <LegendList
                    items={[
                      { label: names.residents, fill: GREEN },
                      { label: names.units, fill: `url(#${PATTERNS.units})` },
                    ]}
                  />
                }
              />
              <Bar dataKey="residents" name={names.residents} fill={GREEN} isAnimationActive={false} maxBarSize={22}>
                <LabelList dataKey="residents" position="right" fill="var(--wk-text)" fontSize={14} fontWeight={600} />
              </Bar>
              <Bar
                dataKey="units"
                name={names.units}
                fill={`url(#${PATTERNS.units})`}
                stroke={GREY}
                isAnimationActive={false}
                maxBarSize={22}
              >
                <LabelList dataKey="units" position="right" fill="var(--wk-text)" fontSize={14} fontWeight={600} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </>
      }
      table={
        <DataTable
          columns={[
            t('adminHome.charts.populationRt.colRt'),
            t('adminHome.charts.populationRt.colResidents'),
            t('adminHome.charts.populationRt.colUnits'),
          ]}
          rows={rows.map((row) => ({
            key: String(row.rt),
            cells: [rtName(row), row.residents, row.units],
          }))}
        />
      }
    />
  );
}

function PopulationAgeChart({ data }: { data: PopulationStatsPayload }) {
  const { t } = useTranslation();
  const rows = ageGroupRows(data).map((row, index) => ({
    ...row,
    label: t(`adminHome.charts.populationAge.groups.${row.key}`),
    fill: CHART_COLORS[index % CHART_COLORS.length] ?? GREEN,
  }));
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  const largest = [...rows].sort((a, b) => b.count - a.count)[0];
  return (
    <ChartCard
      title={t('adminHome.charts.populationAge.title')}
      summary={t('adminHome.charts.populationAge.summary', {
        total,
        group: largest?.label ?? '',
        count: largest?.count ?? 0,
      })}
      isEmpty={total === 0}
      emptyMessage={t('adminHome.charts.empty')}
      tableLabel={t('adminHome.charts.populationAge.table')}
      chartHeight={300}
      chart={
        <ResponsiveContainer width="100%" height="100%">
          <PieChart accessibilityLayer={false}>
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Legend
              content={
                <LegendList
                  items={rows.map((row) => ({ label: `${row.label}: ${row.count}`, fill: row.fill }))}
                />
              }
            />
            <Pie
              data={rows.filter((row) => row.count > 0)}
              dataKey="count"
              nameKey="label"
              innerRadius="52%"
              outerRadius="82%"
              paddingAngle={2}
              stroke="var(--wk-surface)"
              strokeWidth={2}
              isAnimationActive={false}
              rootTabIndex={-1}
              label={(props: {
                value?: unknown;
                cx?: number | string;
                cy?: number | string;
                midAngle?: number | string;
                innerRadius?: number | string;
                outerRadius?: number | string;
              }) => {
                const radius = (Number(props.innerRadius) + Number(props.outerRadius)) / 2;
                const angle = (-Number(props.midAngle) * Math.PI) / 180;
                return (
                  <ValueChip
                    cx={Number(props.cx) + radius * Math.cos(angle)}
                    cy={Number(props.cy) + radius * Math.sin(angle)}
                    value={props.value}
                  />
                );
              }}
              labelLine={false}
            >
              {rows
                .filter((row) => row.count > 0)
                .map((row) => (
                  <Cell key={row.key} fill={row.fill} />
                ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      }
      table={
        <DataTable
          columns={[t('adminHome.charts.populationAge.colGroup'), t('adminHome.charts.populationAge.colCount')]}
          rows={rows.map((row) => ({ key: row.key, cells: [row.label, row.count] }))}
        />
      }
    />
  );
}

/* ---------- community ---------- */

function StatusCountChart({
  title,
  summary,
  tableLabel,
  valueName,
  colStatus,
  colCount,
  rows,
}: {
  title: string;
  summary: string;
  tableLabel: string;
  valueName: string;
  colStatus: string;
  colCount: string;
  rows: BarRow[];
}) {
  const { t } = useTranslation();
  return (
    <ChartCard
      title={title}
      summary={summary}
      isEmpty={rows.every((row) => row.value === 0)}
      emptyMessage={t('adminHome.charts.empty')}
      tableLabel={tableLabel}
      chartHeight={rows.length * 48 + 48}
      chart={<HorizontalBars rows={rows} valueName={valueName} />}
      table={
        <DataTable
          columns={[colStatus, colCount]}
          rows={rows.map((row) => ({ key: row.key, cells: [row.label, row.value] }))}
        />
      }
    />
  );
}

function ReportStatusChart({ counts }: { counts: NonNullable<AdminSummary['reports']> }) {
  const { t } = useTranslation();
  const fills = { new: BLUE, in_progress: AMBER, resolved: GREEN, rejected: GREY } as const;
  const rows = REPORT_STATUSES.map((key) => ({
    key,
    label: t(`status.report.${key}`),
    value: counts[key],
    fill: fills[key],
  }));
  return (
    <StatusCountChart
      title={t('adminHome.charts.reports.title')}
      summary={t('adminHome.charts.reports.summary', {
        open: counts.new + counts.in_progress,
        fresh: counts.new,
        resolved: counts.resolved,
      })}
      tableLabel={t('adminHome.charts.reports.table')}
      valueName={t('adminHome.charts.reports.value')}
      colStatus={t('adminHome.charts.colStatus')}
      colCount={t('adminHome.charts.reports.value')}
      rows={rows}
    />
  );
}

function TicketStatusChart({ counts }: { counts: NonNullable<AdminSummary['tickets']> }) {
  const { t } = useTranslation();
  const fills = { open: BLUE, scheduled: PURPLE, in_progress: AMBER, done: GREEN, cancelled: GREY } as const;
  const rows = TICKET_STATUSES.map((key) => ({
    key,
    label: t(`status.ticket.${key}`),
    value: counts[key],
    fill: fills[key],
  }));
  return (
    <StatusCountChart
      title={t('adminHome.charts.tickets.title')}
      summary={t('adminHome.charts.tickets.summary', {
        open: counts.open + counts.scheduled + counts.in_progress,
        open_now: counts.open,
        done: counts.done,
      })}
      tableLabel={t('adminHome.charts.tickets.table')}
      valueName={t('adminHome.charts.tickets.value')}
      colStatus={t('adminHome.charts.colStatus')}
      colCount={t('adminHome.charts.tickets.value')}
      rows={rows}
    />
  );
}

/* ---------- entry ---------- */

export default function AdminDashboardCharts({
  charts,
  compliance,
  cash,
  population,
  summary,
}: AdminDashboardChartsProps) {
  const { t } = useTranslation();
  const cards: Record<ChartId, () => ReactNode> = {
    complianceTrend: () => (
      <ChartSlot title={t('adminHome.charts.trend.title')} query={compliance}>
        {(data) => <ComplianceTrendChart data={data} />}
      </ChartSlot>
    ),
    cashFlow: () => (
      <ChartSlot title={t('adminHome.charts.cash.title')} query={cash}>
        {(data) => <CashFlowChart data={data} />}
      </ChartSlot>
    ),
    billStatus: () => (
      <ChartSlot title={t('adminHome.charts.bills.title')} query={compliance}>
        {(data) => <BillStatusChart data={data} />}
      </ChartSlot>
    ),
    topArrears: () => (
      <ChartSlot title={t('adminHome.charts.arrears.title')} query={compliance}>
        {(data) => <TopArrearsChart data={data} />}
      </ChartSlot>
    ),
    populationRt: () => (
      <ChartSlot title={t('adminHome.charts.populationRt.title')} query={population}>
        {(data) => <PopulationRtChart data={data} />}
      </ChartSlot>
    ),
    populationAge: () => (
      <ChartSlot title={t('adminHome.charts.populationAge.title')} query={population}>
        {(data) => <PopulationAgeChart data={data} />}
      </ChartSlot>
    ),
    reportStatus: () => (
      <ChartSlot title={t('adminHome.charts.reports.title')} query={summary}>
        {(data) => (data.reports ? <ReportStatusChart counts={data.reports} /> : null)}
      </ChartSlot>
    ),
    ticketStatus: () => (
      <ChartSlot title={t('adminHome.charts.tickets.title')} query={summary}>
        {(data) => (data.tickets ? <TicketStatusChart counts={data.tickets} /> : null)}
      </ChartSlot>
    ),
  };
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {charts.map((id) => (
        <div key={id} className={cn('min-w-0 empty:hidden', id === 'complianceTrend' && 'xl:col-span-2')}>
          {cards[id]()}
        </div>
      ))}
    </div>
  );
}
