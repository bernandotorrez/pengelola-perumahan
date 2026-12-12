import { Defs, LinearGradient, Path, Rect, Stop, Svg } from '@react-pdf/renderer';

/** SatuPagar mark for react-pdf documents. Mirrors components/brand/Logo.tsx. */
export function PdfLogoMark({ size = 34 }: { size?: number }) {
  return (
    <Svg viewBox="0 0 64 64" width={size} height={size}>
      <Defs>
        <LinearGradient id="sp-bg" x1="0.1" y1="0" x2="0.9" y2="1">
          <Stop offset="0" stopColor="#14A688" />
          <Stop offset="1" stopColor="#075543" />
        </LinearGradient>
      </Defs>
      <Rect width={64} height={64} rx={15} fill="url(#sp-bg)" />
      <Rect x={8} y={35} width={48} height={4.5} rx={2.25} fill="#BFE9DD" />
      <Rect x={8} y={43.5} width={48} height={4.5} rx={2.25} fill="#BFE9DD" />
      <Path fill="#FFFFFF" d="M11 29.5 14 25.5 17 29.5V52H11z" />
      <Path fill="#FFFFFF" d="M20 24.5 23 20 26 24.5V52H20z" />
      <Path fill="#F4A582" d="M29 17 32 11.5 35 17V52H29z" />
      <Path fill="#FFFFFF" d="M38 24.5 41 20 44 24.5V52H38z" />
      <Path fill="#FFFFFF" d="M47 29.5 50 25.5 53 29.5V52H47z" />
    </Svg>
  );
}
