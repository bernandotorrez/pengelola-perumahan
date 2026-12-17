import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import {
  ArrowLeft,
  Coins,
  Download,
  FileSpreadsheet,
  Lock,
  Receipt,
  TrendingUp,
  Wallet,
} from '@/components/icons';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Money } from '@/components/common/Money';
import { scrollRegionProps } from '@/components/dashboard/scrollRegion';
import { FilterBar } from '@/components/dashboard/FilterBar';
import { StatCard, StatGrid } from '@/components/dashboard/StatCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/features/auth/useAuth';
import { listDocumentFolders, uploadDocumentFile } from '@/features/documents/api';
import { logDataExport } from '@/lib/dataExportLog';
import { toAppError } from '@/lib/errors';
import { formatDate } from '@/lib/format';
import { hasAnyRole } from '@/lib/permissions';
import { closeFinancePeriod, getFinanceReportData, previewFinancePeriod } from './api';
import { countFinanceReportRows } from './exportRowCount';
import type { ReportKind } from './FinanceReportPdf';

function currentMonth(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${y}-${m}`;
}

export function FinanceReportsPage() {
  const { t } = useTranslation();
  const { claims } = useAuth();
  const queryClient = useQueryClient();
  const estateId = claims?.estate_id ?? '';
  const canClosePeriod = hasAnyRole(claims, ['bendahara', 'super_admin']);

  const [month, setMonth] = useState(currentMonth());
  const [activeTab, setActiveTab] = useState<ReportKind>('cash_flow');
  const [closeOpen, setCloseOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const periodIso = `${month}-01`;

  const reportQuery = useQuery({
    queryKey: ['finance', 'report', periodIso],
    queryFn: () => getFinanceReportData(periodIso),
  });

  const previewQuery = useQuery({
    queryKey: ['finance', 'period-preview', periodIso],
    queryFn: () => previewFinancePeriod(periodIso),
  });

  const report = reportQuery.data;
  const preview = previewQuery.data;

  async function handleExportPdf(kind: ReportKind) {
    if (!report) return;
    setExportingPdf(true);
    try {
      const { generateFinanceReportPdfBlob } = await import('./FinanceReportPdf');
      const blob = await generateFinanceReportPdfBlob(report, kind, t('enums.app_role.ketua_rw'));
      void logDataExport('finance_pdf', countFinanceReportRows(report, kind));
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `laporan-${kind}-${month}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleExportExcel() {
    if (!report) return;
    const { downloadFinanceReportsExcel } = await import('./exportFinanceExcel');
    downloadFinanceReportsExcel(report);
  }

  async function handleClosePeriod() {
    if (!report || !estateId) return;
    setClosing(true);
    try {
      let docId: string | null = null;
      const folders = await listDocumentFolders();
      const finFolder = folders.find((f) => f.system_code === 'finance_reports') ?? folders[0];

      if (finFolder) {
        const { generateFinanceReportPdfBlob } = await import('./FinanceReportPdf');
        const blob = await generateFinanceReportPdfBlob(report, 'cash_flow', t('enums.app_role.ketua_rw'));
        const doc = await uploadDocumentFile({
          estateId,
          folderId: finFolder.id,
          title: `Laporan Keuangan ${month}`,
          description: `Laporan arus kas & tutup buku periode ${month}`,
          accessLevel: 'residents',
          docDate: periodIso,
          file: blob,
          fileName: `laporan-keuangan-${month}.pdf`,
          mimeType: 'application/pdf',
        });
        docId = doc.id;
      }

      await closeFinancePeriod(periodIso, docId);
      toast.success(`Tutup buku periode ${month} selesai & laporan diterbitkan ke Dokumen.`);
      setCloseOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['finance'] });
      await queryClient.invalidateQueries({ queryKey: ['documents'] });
    } catch (err: unknown) {
      toast.error(t(toAppError(err).messageKey, t('errors.unknown')));
    } finally {
      setClosing(false);
    }
  }

  const cashTotals = (report?.cash_flow ?? []).reduce(
    (sum, acc) => ({
      opening: sum.opening + acc.opening_balance,
      totalIn: sum.totalIn + acc.total_in,
      totalOut: sum.totalOut + acc.total_out,
      closing: sum.closing + acc.closing_balance,
    }),
    { opening: 0, totalIn: 0, totalOut: 0, closing: 0 },
  );

  const pendingTotal =
    (preview?.pending_payments_count ?? 0) + (preview?.pending_cash_tx_count ?? 0);

  return (
    <div className="space-y-6">
      <Button asChild variant="ghost" size="sm">
        <Link to="/admin/kas">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Kembali ke Kas & Rekening</span>
        </Link>
      </Button>

      <PageHeader
        title="Laporan Bendahara & Tutup Buku"
        subtitle="5 laporan resmi PRD F02 dengan ekspor PDF, Excel, dan penguncian periode bulanan."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!report}
              onClick={handleExportExcel}
            >
              <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
              <span>Ekspor Excel (5 Sheet)</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!report}
              loading={exportingPdf}
              onClick={() => handleExportPdf(activeTab)}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Unduh PDF Tab Ini</span>
            </Button>
            {canClosePeriod && !preview?.is_closed ? (
              <Button type="button" size="sm" onClick={() => setCloseOpen(true)}>
                <Lock className="h-4 w-4" aria-hidden="true" />
                <span>Tutup Buku {month}</span>
              </Button>
            ) : null}
          </div>
        }
      />

      <FilterBar
        label="Periode laporan"
        actions={
          preview?.is_closed ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1.5 text-sm font-semibold text-success-text">
              <Lock className="size-4" aria-hidden="true" />
              Periode Sudah Ditutup
            </span>
          ) : pendingTotal > 0 ? (
            <span className="rounded-full bg-warning-soft px-3 py-1.5 text-sm font-semibold text-warning-text">
              {pendingTotal} antrean menunggu persetujuan pada bulan ini
            </span>
          ) : null
        }
      >
        <FormField label="Periode Laporan">
          <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
        </FormField>
      </FilterBar>

      {report ? (
        <StatGrid>
          <StatCard
            label="Saldo awal"
            value={<Money amount={cashTotals.opening} />}
            icon={Wallet}
          />
          <StatCard
            label="Pemasukan"
            value={<Money amount={cashTotals.totalIn} />}
            icon={TrendingUp}
            tone="success"
          />
          <StatCard
            label="Pengeluaran"
            value={<Money amount={cashTotals.totalOut} />}
            icon={Receipt}
            tone="danger"
          />
          <StatCard
            label="Saldo akhir"
            value={<Money amount={cashTotals.closing} />}
            icon={Coins}
            tone="info"
          />
        </StatGrid>
      ) : null}

      {reportQuery.isLoading ? (
        <Skeleton className="h-72 w-full" />
      ) : !report ? (
        <EmptyState title="Data laporan tidak tersedia" />
      ) : (
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as ReportKind)}>
          <TabsList className="flex flex-wrap">
            <TabsTrigger value="cash_flow">1. Arus Kas</TabsTrigger>
            <TabsTrigger value="daily_ledger">2. Buku Kas Harian</TabsTrigger>
            <TabsTrigger value="ipl_recap">3. Rekap IPL</TabsTrigger>
            <TabsTrigger value="arrears">4. Tunggakan</TabsTrigger>
            <TabsTrigger value="levies_recap">5. Iuran Insidental</TabsTrigger>
          </TabsList>

          <TabsContent value="cash_flow" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Saldo Awal & Akhir per Akun Kas</CardTitle>
              </CardHeader>
              <CardContent {...scrollRegionProps('Tabel laporan keuangan', 'pt-4')}>
                <table className="sp-table">
                  <thead>
                    <tr>
                      <th>Akun Kas</th>
                      <th>Saldo Awal</th>
                      <th>Masuk</th>
                      <th>Keluar</th>
                      <th>Saldo Akhir</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.cash_flow.map((acc) => (
                      <tr
                        key={acc.cash_account_id}
                        className="border-b border-divider last:border-b-0"
                      >
                        <td className="font-medium">{acc.name}</td>
                        <td className="num">
                          <Money amount={acc.opening_balance} />
                        </td>
                        <td className="num text-success-text">
                          <Money amount={acc.total_in} />
                        </td>
                        <td className="num text-danger-text">
                          <Money amount={acc.total_out} />
                        </td>
                        <td className="num font-bold">
                          <Money amount={acc.closing_balance} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="daily_ledger">
            <Card>
              <CardContent {...scrollRegionProps('Tabel laporan keuangan', 'pt-4')}>
                <table className="sp-table">
                  <thead>
                    <tr>
                      <th>Tanggal</th>
                      <th>Akun Kas</th>
                      <th>Kategori</th>
                      <th>Keterangan</th>
                      <th>Nominal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.daily_ledger.map((tx) => (
                      <tr key={tx.id} className="border-b border-divider last:border-b-0">
                        <td>{formatDate(tx.trx_date)}</td>
                        <td>{tx.account_name}</td>
                        <td>{tx.category_name}</td>
                        <td>{tx.description}</td>
                        <td className="num font-medium">
                          {tx.direction === 'in' ? '+' : '−'}
                          <Money amount={tx.amount} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="ipl_recap">
            <Card>
              <CardContent {...scrollRegionProps('Tabel laporan keuangan', 'pt-4')}>
                <table className="sp-table">
                  <thead>
                    <tr>
                      <th>RT / Blok</th>
                      <th>Lunas / Total</th>
                      <th>Kepatuhan</th>
                      <th>Terkumpul</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.ipl_recap.map((r) => (
                      <tr
                        key={`${r.rt_number}-${r.block_code}`}
                        className="border-b border-divider last:border-b-0"
                      >
                        <td className="font-medium">
                          RT {String(r.rt_number).padStart(2, '0')} · Blok {r.block_code}
                        </td>
                        <td className="num">
                          {r.paid_units} / {r.billable_units}
                        </td>
                        <td className="num">{r.compliance_percent}%</td>
                        <td className="num font-medium">
                          <Money amount={r.collected_amount} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="arrears">
            <Card>
              <CardContent {...scrollRegionProps('Tabel laporan keuangan', 'pt-4')}>
                <table className="sp-table">
                  <thead>
                    <tr>
                      <th>Rumah</th>
                      <th>RT</th>
                      <th>Bulan Tertunggak</th>
                      <th>Total Tunggakan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.arrears.map((a) => (
                      <tr key={a.unit_label} className="border-b border-divider last:border-b-0">
                        <td className="font-semibold">{a.unit_label}</td>
                        <td>RT {String(a.rt_number).padStart(2, '0')}</td>
                        <td className="num">{a.months_unpaid} bulan</td>
                        <td className="num font-bold text-danger-text">
                          <Money amount={a.total_arrears} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="levies_recap">
            <Card>
              <CardContent {...scrollRegionProps('Tabel laporan keuangan', 'pt-4')}>
                <table className="sp-table">
                  <thead>
                    <tr>
                      <th>Nama Iuran</th>
                      <th>Jatuh Tempo</th>
                      <th>Lunas / Total</th>
                      <th>Terkumpul</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.levies_recap.map((l) => (
                      <tr key={l.id} className="border-b border-divider last:border-b-0">
                        <td className="font-medium">{l.name}</td>
                        <td>{formatDate(l.due_date)}</td>
                        <td className="num">
                          {l.paid_bills} / {l.total_bills}
                        </td>
                        <td className="num font-medium">
                          <Money amount={l.collected_amount} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}

      <ConfirmDialog
        open={closeOpen}
        onOpenChange={setCloseOpen}
        title={`Tutup Buku Periode ${month}?`}
        description="Setelah ditutup, transaksi pada bulan tersebut terkunci permanen dan PDF laporan arus kas disimpan otomatis ke Dokumen warga."
        confirmLabel="Tutup Buku Sekarang"
        loading={closing}
        onConfirm={handleClosePeriod}
      />
    </div>
  );
}
