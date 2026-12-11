const tokenPattern = /^[A-Za-z0-9_-]{22}$/;
const cardPathPattern = /^\/g\/([A-Za-z0-9_-]{22})$/;

export function readVisitorQrToken(input: string, origin: string) {
  const value = input.trim();
  if (tokenPattern.test(value)) return value;
  try {
    const card = new URL(value, origin);
    if (card.origin !== origin) return null;
    return cardPathPattern.exec(card.pathname)?.[1] ?? null;
  } catch {
    return null;
  }
}
