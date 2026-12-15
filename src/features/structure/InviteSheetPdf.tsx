import { Document, Image, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer';
import { PdfLogoMark } from '@/components/brand/PdfLogo';
import { fitFontSize } from '@/lib/pdfText';
import QRCode from 'qrcode';

// Width left for the code inside its box on the card (A4 content width minus card padding, QR and box padding).
const CODE_MAX_WIDTH = 360;

export interface InviteCardItem {
  unitLabel: string;
  rtNumber: number;
  code: string;
  redeemUrl: string;
  qrDataUrl: string;
}

const styles = StyleSheet.create({
  page: {
    padding: 28,
    backgroundColor: '#FFFFFF',
    fontFamily: 'Helvetica',
  },
  header: {
    marginBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#D3D9D6',
    paddingBottom: 10,
  },
  title: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#08614F',
  },
  subtitle: {
    fontSize: 10,
    color: '#4F5B56',
    marginTop: 4,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#0B7A64',
    borderRadius: 8,
    padding: 16,
    marginBottom: 14,
  },
  info: {
    flex: 1,
    paddingRight: 16,
  },
  unitHeading: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#1C2421',
  },
  meta: {
    fontSize: 10,
    color: '#4F5B56',
    marginTop: 4,
  },
  codeBox: {
    marginTop: 10,
    backgroundColor: '#E8F5F1',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 6,
  },
  codeText: {
    fontSize: 14,
    fontWeight: 'bold',
    letterSpacing: 1.2,
    color: '#064C3E',
  },
  hint: {
    fontSize: 9,
    color: '#4F5B56',
    marginTop: 8,
  },
  qr: {
    width: 96,
    height: 96,
  },
});

function InviteSheetDocument({ items }: { items: InviteCardItem[] }) {
  return (
    <Document title="Kartu Kode Undangan SatuPagar">
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <PdfLogoMark size={30} />
          <Text style={styles.title}>Kartu Kode Undangan Rumah — SatuPagar</Text>
          <Text style={styles.subtitle}>
            Serahkan kartu ini kepada penghuni sah. Kode berlaku 90 hari sejak diterbitkan.
          </Text>
        </View>
        {items.map((item) => (
          <View key={`${item.unitLabel}-${item.code}`} style={styles.card}>
            <View style={styles.info}>
              <Text style={styles.unitHeading}>
                Rumah {item.unitLabel} · RT {String(item.rtNumber).padStart(2, '0')}
              </Text>
              <Text style={styles.meta}>
                Daftar akun di {item.redeemUrl}, lalu masukkan kode rumah di bawah ini:
              </Text>
              <View style={styles.codeBox}>
                <Text
                  style={[
                    styles.codeText,
                    {
                      fontSize: fitFontSize(item.code, CODE_MAX_WIDTH, {
                        base: 14,
                        min: 7,
                        bold: true,
                        letterSpacing: 1.2,
                      }),
                    },
                  ]}
                >
                  {item.code}
                </Text>
              </View>
              <Text style={styles.hint}>
                Atau pindai kode QR di samping menggunakan kamera ponsel Anda.
              </Text>
            </View>
            <Image src={item.qrDataUrl} style={styles.qr} />
          </View>
        ))}
      </Page>
    </Document>
  );
}

export async function generateInvitePdfBlob(
  cards: Array<{ unitLabel: string; rtNumber: number; code: string }>,
  origin: string,
): Promise<Blob> {
  const items: InviteCardItem[] = await Promise.all(
    cards.map(async (c) => {
      const redeemUrl = `${origin}/daftar/kode?code=${encodeURIComponent(c.code)}`;
      const qrDataUrl = await QRCode.toDataURL(redeemUrl, { width: 220, margin: 1 });
      return {
        unitLabel: c.unitLabel,
        rtNumber: c.rtNumber,
        code: c.code,
        redeemUrl: `${origin}/daftar/kode`,
        qrDataUrl,
      };
    }),
  );

  return pdf(<InviteSheetDocument items={items} />).toBlob();
}
