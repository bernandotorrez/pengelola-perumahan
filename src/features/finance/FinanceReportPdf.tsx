import { Document, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer';
import { PdfLogoMark } from '@/components/brand/PdfLogo';
import { formatDate, formatRupiah } from '@/lib/format';
import type { FinanceReportData } from './api';

export type ReportKind = 'cash_flow' | 'daily_ledger' | 'ipl_recap' | 'arrears' | 'levies_recap';

const styles = StyleSheet.create({
  page: { padding: 30, backgroundColor: '#FFFFFF', fontFamily: 'Helvetica', color: '#1C2421' },
  header: {
    borderBottomWidth: 2,
    borderBottomColor: '#0B7A64',
    paddingBottom: 10,
    marginBottom: 14,
  },
  estateTitle: { fontSize: 15, fontWeight: 'bold', color: '#08614F' },
  subText: { fontSize: 9, color: '#4F5B56', marginTop: 2 },
  reportTitle: { fontSize: 13, fontWeight: 'bold', marginTop: 10, marginBottom: 6 },
  sectionTitle: { fontSize: 11, fontWeight: 'bold', marginTop: 12, marginBottom: 6 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: '#E5EAE8',
    fontSize: 9,
  },
  headRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1.5,
    borderBottomColor: '#0B7A64',
    fontSize: 9,
    fontWeight: 'bold',
  },
  signatures: {
    marginTop: 28,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sigBox: { width: '44%', alignItems: 'center', fontSize: 9 },
  sigLine: { marginTop: 34, borderTopWidth: 1, borderTopColor: '#1C2421', paddingTop: 4 },
});

const REPORT_TITLES: Record<ReportKind, string> = {
  cash_flow: 'Laporan Arus Kas Bulanan',
  daily_ledger: 'Buku Kas Harian',
  ipl_recap: 'Rekap Kepatuhan IPL Bulanan per RT & Blok',
  arrears: 'Daftar Tunggakan per Rumah',
  levies_recap: 'Rekap Iuran Insidental',
};

function FinanceReportPdfDocument({
  data,
  kind,
  chairTitle,
}: {
  data: FinanceReportData;
  kind: ReportKind;
  chairTitle: string;
}) {
  return (
    <Document title={`${REPORT_TITLES[kind]} — ${data.meta.period}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <PdfLogoMark size={30} />
          <Text style={styles.estateTitle}>PAGUYUBAN WARGA {data.meta.estate_name.toUpperCase()}</Text>
          {data.meta.address ? (
            <Text style={styles.subText}>
              {data.meta.address}
              {data.meta.city ? `, ${data.meta.city}` : ''}
            </Text>
          ) : null}
          <Text style={styles.reportTitle}>{REPORT_TITLES[kind]}</Text>
          <Text style={styles.subText}>
            Periode: {formatDate(data.meta.from_date)} s.d. {formatDate(data.meta.to_date)}
            {data.meta.is_closed ? ' (Periode Tertutup / Final)' : ''}
          </Text>
        </View>

        {kind === 'cash_flow' ? (
          <>
            <Text style={styles.sectionTitle}>Saldo Awal & Saldo Akhir per Akun Kas</Text>
            <View style={styles.headRow}>
              <Text>Akun Kas</Text>
              <Text>Awal | Masuk | Keluar | Akhir</Text>
            </View>
            {data.cash_flow.map((acc) => (
              <View key={acc.cash_account_id} style={styles.row}>
                <Text>{acc.name}</Text>
                <Text>
                  {formatRupiah(acc.opening_balance)} | {formatRupiah(acc.total_in)} |{' '}
                  {formatRupiah(acc.total_out)} | {formatRupiah(acc.closing_balance)}
                </Text>
              </View>
            ))}

            <Text style={styles.sectionTitle}>Ringkasan per Kategori</Text>
            {data.by_category.map((cat, idx) => (
              <View key={`${cat.direction}-${cat.category_name}-${idx}`} style={styles.row}>
                <Text>
                  [{cat.direction === 'in' ? 'MASUK' : 'KELUAR'}] {cat.category_name}
                  {cat.is_reclassification ? ' (Reklasifikasi)' : ''}
                </Text>
                <Text>{formatRupiah(cat.total)}</Text>
              </View>
            ))}
          </>
        ) : null}

        {kind === 'daily_ledger' ? (
          <>
            <View style={styles.headRow}>
              <Text>Tanggal · Kas · Keterangan</Text>
              <Text>Nominal</Text>
            </View>
            {data.daily_ledger.map((tx) => (
              <View key={tx.id} style={styles.row}>
                <Text>
                  {formatDate(tx.trx_date)} · {tx.account_name} · {tx.category_name}:{' '}
                  {tx.description}
                </Text>
                <Text>
                  {tx.direction === 'in' ? '+' : '-'} {formatRupiah(tx.amount)}
                </Text>
              </View>
            ))}
          </>
        ) : null}

        {kind === 'ipl_recap' ? (
          <>
            <View style={styles.headRow}>
              <Text>RT / Blok</Text>
              <Text>Lunas / Total · Terkumpul</Text>
            </View>
            {data.ipl_recap.map((r) => (
              <View key={`${r.rt_number}-${r.block_code}`} style={styles.row}>
                <Text>
                  RT {String(r.rt_number).padStart(2, '0')} · Blok {r.block_code}
                </Text>
                <Text>
                  {r.paid_units}/{r.billable_units} ({r.compliance_percent}%) ·{' '}
                  {formatRupiah(r.collected_amount)}
                </Text>
              </View>
            ))}
          </>
        ) : null}

        {kind === 'arrears' ? (
          <>
            <View style={styles.headRow}>
              <Text>Rumah / RT</Text>
              <Text>Bulan · Total Tunggakan</Text>
            </View>
            {data.arrears.map((a) => (
              <View key={a.unit_label} style={styles.row}>
                <Text>
                  {a.unit_label} (RT {String(a.rt_number).padStart(2, '0')})
                </Text>
                <Text>
                  {a.months_unpaid} bln · {formatRupiah(a.total_arrears)}
                </Text>
              </View>
            ))}
          </>
        ) : null}

        {kind === 'levies_recap' ? (
          <>
            <View style={styles.headRow}>
              <Text>Nama Iuran Insidental</Text>
              <Text>Lunas · Terkumpul</Text>
            </View>
            {data.levies_recap.map((l) => (
              <View key={l.id} style={styles.row}>
                <Text>{l.name}</Text>
                <Text>
                  {l.paid_bills}/{l.total_bills} · {formatRupiah(l.collected_amount)}
                </Text>
              </View>
            ))}
          </>
        ) : null}

        <View style={styles.signatures}>
          <View style={styles.sigBox}>
            <Text>Disusun oleh Bendahara,</Text>
            <Text style={styles.sigLine}>{data.meta.treasurer_name}</Text>
          </View>
          <View style={styles.sigBox}>
            <Text>Mengetahui {chairTitle},</Text>
            <Text style={styles.sigLine}>{data.meta.rw_chair_name}</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}

export async function generateFinanceReportPdfBlob(
  data: FinanceReportData,
  kind: ReportKind,
  /** The estate's own name for the head role, e.g. "Ketua Paguyuban". */
  chairTitle = 'Ketua Paguyuban',
): Promise<Blob> {
  return pdf(<FinanceReportPdfDocument data={data} kind={kind} chairTitle={chairTitle} />).toBlob();
}
