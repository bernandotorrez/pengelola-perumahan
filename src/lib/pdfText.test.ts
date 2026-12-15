import { describe, expect, it } from 'vitest';
import { fitFontSize } from './pdfText';

describe('fitFontSize', () => {
  it('keeps the base size when the text already fits on one line', () => {
    expect(fitFontSize('KWT-0001', 190, { base: 11, min: 6, bold: true })).toBe(11);
  });

  it('shrinks a long code until it fits the width', () => {
    const code = 'KWT/KIR2/2026/12/000123';
    const size = fitFontSize(code, 120, { base: 11, min: 6, bold: true });
    expect(size).toBeLessThan(11);
    // Conservative glyph width (0.7em) times the length must stay within the width.
    expect(code.length * size * 0.7).toBeLessThanOrEqual(120);
  });

  it('accounts for letter spacing, which does not shrink with the font', () => {
    const withSpacing = fitFontSize('ABCD-EFGH-IJKL', 120, { base: 14, min: 6, bold: true, letterSpacing: 1.2 });
    const without = fitFontSize('ABCD-EFGH-IJKL', 120, { base: 14, min: 6, bold: true });
    expect(withSpacing).toBeLessThan(without);
  });

  it('never goes below the minimum size', () => {
    expect(fitFontSize('X'.repeat(200), 100, { base: 11, min: 6 })).toBe(6);
  });

  it('returns the base size for empty text', () => {
    expect(fitFontSize('', 100, { base: 11, min: 6 })).toBe(11);
  });
});
