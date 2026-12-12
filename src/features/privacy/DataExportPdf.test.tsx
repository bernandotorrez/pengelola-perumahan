import { describe, expect, it } from 'vitest';
import { generateDataExportPdfBlob } from './DataExportPdf';

describe('generateDataExportPdfBlob', () => {
  it('renders a real PDF document from the export JSON', async () => {
    const blob = await generateDataExportPdfBlob({
      format_version: 1,
      generated_at: '2026-12-12T03:30:00+00:00',
      account: { email: 'sari@kir2.test' },
      profile: { full_name: 'Bu Sari' },
      residents: [{ full_name: 'Bu Sari', nik_masked: '3201••••••••0001' }],
      panic_events: [],
    });

    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(1000);
    const header = new TextDecoder().decode(await blob.slice(0, 5).arrayBuffer());
    expect(header).toBe('%PDF-');
  }, 20_000);
});
