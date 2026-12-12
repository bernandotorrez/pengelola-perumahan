// Pure helpers for the Storage retention functions (attendance-retention).
// No Deno globals here so Vitest can exercise them.

export const ATTENDANCE_BUCKET = 'security-attendance';
export const MAX_BATCHES_PER_RUN = 5;

// {estate_id}/{shift_id}/{uuid}.{jpg|png|webp}, the only shape private.is_attendance_photo() accepts.
const ATTENDANCE_PHOTO_PATH = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

export function isAttendancePhotoPath(value: unknown): value is string {
  return typeof value === 'string' && ATTENDANCE_PHOTO_PATH.test(value);
}

/**
 * Reads the rows returned by list_retired_attendance_photos(). Only well-formed attendance photo paths are
 * returned, so a bad queue row can never make the function remove another kind of object (for example the
 * visitor photos that share the bucket).
 */
export function deletablePaths(rows: unknown): string[] {
  if (!Array.isArray(rows)) return [];
  const paths: string[] = [];
  for (const row of rows) {
    const path = typeof row === 'object' && row !== null ? (row as Record<string, unknown>).object_path : undefined;
    if (isAttendancePhotoPath(path) && !paths.includes(path)) paths.push(path);
  }
  return paths;
}

/** Constant-time comparison of the internal secret header. */
export function secretMatches(expected: string | undefined | null, provided: string | null): boolean {
  if (!expected || provided === null) return false;
  const encoder = new TextEncoder();
  const a = encoder.encode(expected);
  const b = encoder.encode(provided);
  let diff = a.length ^ b.length;
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return diff === 0;
}
