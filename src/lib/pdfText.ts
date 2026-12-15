// react-pdf has no `white-space: nowrap`, so a long code (receipt number, verification link)
// wraps onto a second line. Instead of letting it wrap, pick a font size at which the text
// fits one line of the given width. Widths are a deliberately conservative Helvetica
// estimate (capitals and digits are wider than the average letter), so the result errs
// on the small side rather than wrapping.
const GLYPH_WIDTH_EM = { regular: 0.6, bold: 0.7 } as const;

export interface FitFontSizeOptions {
  /** Preferred size, used whenever the text already fits. */
  base: number;
  /** Floor so a very long value never becomes unreadable. */
  min: number;
  bold?: boolean;
  /** Letter spacing in points. It is fixed, so it does not shrink with the font. */
  letterSpacing?: number;
}

export function fitFontSize(text: string, maxWidth: number, options: FitFontSizeOptions): number {
  const { base, min, bold = false, letterSpacing = 0 } = options;
  if (!text) return base;
  const em = bold ? GLYPH_WIDTH_EM.bold : GLYPH_WIDTH_EM.regular;
  const fits = (size: number) => text.length * (size * em + letterSpacing) <= maxWidth;
  if (fits(base)) return base;
  const size = (maxWidth / text.length - letterSpacing) / em;
  return Math.max(min, Math.floor(size * 10) / 10);
}
