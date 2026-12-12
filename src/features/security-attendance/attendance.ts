const MINUTE = 60_000;

export function getCheckInStatus(startAt: string, now: number) {
  const elapsedMinutes = (now - Date.parse(startAt)) / MINUTE;
  if (elapsedMinutes < -15) return 'too_early';
  if (elapsedMinutes > 30) return 'closed';
  return elapsedMinutes > 15 ? 'late' : 'open';
}
