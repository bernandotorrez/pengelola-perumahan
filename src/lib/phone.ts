const PHONE_REGEX = /^62[0-9]{8,13}$/;

export function normalizePhone(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) {
    return null;
  }
  let digits = trimmed.replace(/\D/g, '');
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  }
  if (!PHONE_REGEX.test(digits)) {
    return null;
  }
  return digits;
}

export function formatPhoneDisplay(normalized: string | null | undefined): string {
  if (!normalized) {
    return '';
  }
  return normalized.startsWith('62') ? `0${normalized.slice(2)}` : normalized;
}
