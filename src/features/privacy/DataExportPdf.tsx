import { Document, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer';
import { PdfLogoMark } from '@/components/brand/PdfLogo';
import { APP_NAME } from '@/lib/brand';
import { buildExportModel, translate, type PdfExportModel, type Translate } from './exportSections';

const styles = StyleSheet.create({
  page: {
    paddingTop: 36,
    paddingBottom: 48,
    paddingHorizontal: 36,
    backgroundColor: '#FFFFFF',
    fontFamily: 'Helvetica',
    fontSize: 9,
    color: '#1C2421',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: '#0B7A64',
    paddingBottom: 10,
    marginBottom: 12,
  },
  headerText: { marginLeft: 10, flex: 1 },
  brand: { fontSize: 11, fontWeight: 'bold', color: '#08614F' },
  title: { fontSize: 16, fontWeight: 'bold', marginTop: 2 },
  meta: { fontSize: 9, color: '#4F5B56', marginTop: 3 },
  note: {
    fontSize: 8.5,
    color: '#4F5B56',
    backgroundColor: '#F1F5F3',
    padding: 8,
    borderRadius: 4,
    marginBottom: 6,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#08614F',
    marginTop: 14,
    marginBottom: 6,
  },
  empty: { color: '#4F5B56', fontStyle: 'italic' },
  record: {
    borderWidth: 1,
    borderColor: '#D3D9D6',
    borderRadius: 4,
    marginBottom: 6,
  },
  recordTitle: {
    fontSize: 8,
    fontWeight: 'bold',
    color: '#4F5B56',
    backgroundColor: '#F1F5F3',
    paddingVertical: 3,
    paddingHorizontal: 6,
  },
  row: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#E5EAE8',
    paddingVertical: 3,
    paddingHorizontal: 6,
  },
  label: { width: '34%', color: '#4F5B56', paddingRight: 6 },
  value: { width: '66%' },
  footer: {
    position: 'absolute',
    bottom: 22,
    left: 36,
    right: 36,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 8,
    color: '#4F5B56',
  },
});

function DataExportDocument({ model, t }: { model: PdfExportModel; t: Translate }) {
  const accountLine =
    model.name && model.email ? t('privacy_tools.pdf.account_line', { name: model.name, email: model.email }) : null;
  return (
    <Document title={t('privacy_tools.pdf.title')} author={APP_NAME} creator={APP_NAME}>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <PdfLogoMark size={36} />
          <View style={styles.headerText}>
            <Text style={styles.brand}>{APP_NAME}</Text>
            <Text style={styles.title}>{t('privacy_tools.pdf.title')}</Text>
            {model.generatedAt ? (
              <Text style={styles.meta}>{t('privacy_tools.pdf.generated', { date: model.generatedAt })}</Text>
            ) : null}
            {accountLine ? <Text style={styles.meta}>{accountLine}</Text> : null}
          </View>
        </View>
        <Text style={styles.note}>{t('privacy_tools.pdf.privacy_note')}</Text>

        {model.sections.map((section) => (
          <View key={section.key}>
            <Text style={styles.sectionTitle} minPresenceAhead={60}>
              {section.title}
            </Text>
            {section.records.length === 0 ? (
              <Text style={styles.empty}>{t('privacy_tools.pdf.empty')}</Text>
            ) : (
              section.records.map((fields, index) => (
                <View key={index} style={styles.record}>
                  {section.isList ? (
                    <Text style={styles.recordTitle}>{t('privacy_tools.pdf.item', { number: index + 1 })}</Text>
                  ) : null}
                  {fields.map((field, fieldIndex) => (
                    <View key={fieldIndex} style={styles.row} wrap={false}>
                      <Text style={styles.label}>{field.label}</Text>
                      <Text style={styles.value}>{field.value}</Text>
                    </View>
                  ))}
                </View>
              ))
            )}
          </View>
        ))}

        <View style={styles.footer} fixed>
          <Text>{`${APP_NAME} - ${t('privacy_tools.pdf.title')}`}</Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              t('privacy_tools.pdf.page', { page: pageNumber, total: totalPages })
            }
          />
        </View>
      </Page>
    </Document>
  );
}

/** Renders the personal-data export JSON as a PDF in the browser. The data never leaves the device. */
export async function generateDataExportPdfBlob(data: unknown): Promise<Blob> {
  const model = buildExportModel(data, translate);
  return pdf(<DataExportDocument model={model} t={translate} />).toBlob();
}
