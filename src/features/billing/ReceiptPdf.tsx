import { Document, Image, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer';
import QRCode from 'qrcode';
import { PdfLogoMark } from '@/components/brand/PdfLogo';
import { formatDateTime, formatRupiah } from '@/lib/format';
import type { ReceiptRow, ReceiptSnapshotData } from './api';

const styles = StyleSheet.create({
  page: {
    padding: 32,
    backgroundColor: '#FFFFFF',
    fontFamily: 'Helvetica',
    color: '#1C2421',
  },
  header: {
    borderBottomWidth: 2,
    borderBottomColor: '#0B7A64',
    paddingBottom: 10,
    marginBottom: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: { fontSize: 16, fontWeight: 'bold', color: '#08614F' },
  subtitle: { fontSize: 10, color: '#4F5B56', marginTop: 3 },
  numberText: { fontSize: 11, fontWeight: 'bold' },
  watermark: {
    marginBottom: 12,
    padding: 8,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#DC2626',
    color: '#991B1B',
    fontSize: 12,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
    fontSize: 10,
  },
  table: {
    marginTop: 14,
    marginBottom: 16,
    borderTopWidth: 1,
    borderTopColor: '#D3D9D6',
  },
  tableRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E5EAE8',
    fontSize: 10,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderBottomColor: '#0B7A64',
    fontSize: 12,
    fontWeight: 'bold',
  },
  footer: {
    marginTop: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  qr: { width: 92, height: 92 },
  note: { fontSize: 9, color: '#4F5B56', maxWidth: 320 },
});

function ReceiptPdfDocument({
  receipt,
  snapshot,
  qrDataUrl,
  verifyUrl,
}: {
  receipt: ReceiptRow;
  snapshot: ReceiptSnapshotData;
  qrDataUrl: string;
  verifyUrl: string;
}) {
  return (
    <Document title={`Kuitansi ${receipt.number}`}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <PdfLogoMark size={34} />
            <View style={{ marginLeft: 10 }}>
              <Text style={styles.title}>{snapshot.estate || 'Paguyuban Warga KIR 2'}</Text>
              <Text style={styles.subtitle}>KUITANSI PEMBAYARAN RESMI · SatuPagar</Text>
            </View>
          </View>
          <View>
            <Text style={styles.numberText}>{receipt.number}</Text>
            <Text style={styles.subtitle}>{formatDateTime(receipt.issued_at)}</Text>
          </View>
        </View>

        {receipt.voided_at ? (
          <View style={styles.watermark}>
            <Text>DIBATALKAN ({receipt.void_reason || 'Dibatalkan bendahara'})</Text>
          </View>
        ) : null}

        <View style={styles.metaRow}>
          <Text>Rumah / Blok: {snapshot.unit_label}</Text>
          <Text>Pembayar: {snapshot.payer_name}</Text>
        </View>
        <View style={styles.metaRow}>
          <Text>Metode: {snapshot.method}</Text>
          <Text>Verifikator: {snapshot.verifier_name}</Text>
        </View>

        <View style={styles.table}>
          {snapshot.items.map((item) => (
            <View key={item.bill_id} style={styles.tableRow}>
              <Text>{item.label}</Text>
              <Text>{formatRupiah(item.amount)}</Text>
            </View>
          ))}
          <View style={styles.totalRow}>
            <Text>Total Diterima</Text>
            <Text>{formatRupiah(snapshot.total)}</Text>
          </View>
        </View>

        <View style={styles.footer}>
          <View>
            <Text style={styles.note}>
              Kuitansi ini sah dan diterbitkan secara digital. Pindai kode QR atau buka tautan
              verifikasi untuk memeriksa keasliannya:
            </Text>
            <Text style={[styles.note, { marginTop: 4 }]}>{verifyUrl}</Text>
          </View>
          <Image src={qrDataUrl} style={styles.qr} />
        </View>
      </Page>
    </Document>
  );
}

export async function generateReceiptPdfBlob(
  receipt: ReceiptRow,
  snapshot: ReceiptSnapshotData,
  verifyUrl: string,
): Promise<Blob> {
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
    margin: 1,
    width: 240,
    errorCorrectionLevel: 'M',
  });
  return pdf(
    <ReceiptPdfDocument
      receipt={receipt}
      snapshot={snapshot}
      qrDataUrl={qrDataUrl}
      verifyUrl={verifyUrl}
    />,
  ).toBlob();
}
