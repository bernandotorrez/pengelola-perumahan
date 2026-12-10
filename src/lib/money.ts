export function parseRupiahInput(text: string): number | null {
  const trimmed = text.trim();
  if (!trimmed) {
    return null;
  }
  const stripped = trimmed.replace(/rp/gi, '').replace(/[\s.]/g, '');
  if (!/^\d+$/.test(stripped)) {
    return null;
  }
  const value = Number.parseInt(stripped, 10);
  if (!Number.isSafeInteger(value)) {
    return null;
  }
  return value;
}

export function formatRupiahInput(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '';
  }
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(value);
}
