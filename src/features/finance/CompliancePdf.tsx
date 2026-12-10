import { Document, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer';
import { formatPeriod } from '@/lib/format';
import type { ReportSheet } from './exportCompliance';

const styles = StyleSheet.create({
  page: { padding: 32, fontSize: 9, fontFamily: 'Helvetica', color: '#17231f' },
  title: { fontSize: 18, fontWeight: 'bold' },
  heading: { fontSize: 13, fontWeight: 'bold', marginVertical: 12 },
  row: { flexDirection: 'row', borderBottomWidth: 1, borderColor: '#d9e1dc', paddingVertical: 5 },
  header: { backgroundColor: '#e3f2e9', fontWeight: 'bold' },
  cell: { flexBasis: 0, flexGrow: 1, paddingHorizontal: 4 },
});

export async function downloadCompliancePdf(
  filename: string,
  period: string,
  sheets: ReportSheet[],
) {
  const blob = await pdf(
    <Document>
      {sheets.map((sheet) => (
        <Page key={sheet.title} size="A4" orientation="landscape" style={styles.page}>
          <Text style={styles.title}>Kepatuhan Pembayaran IPL</Text>
          <Text>{formatPeriod(period)}</Text>
          <Text style={styles.heading}>{sheet.title}</Text>
          <View style={[styles.row, styles.header]} fixed>
            {sheet.header.map((label) => (
              <Text key={label} style={styles.cell}>
                {label}
              </Text>
            ))}
          </View>
          {sheet.rows.map((row, index) => (
            <View key={index} style={styles.row} wrap={false}>
              {row.map((value, cell) => (
                <Text key={cell} style={styles.cell}>
                  {value}
                </Text>
              ))}
            </View>
          ))}
        </Page>
      ))}
    </Document>,
  ).toBlob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
