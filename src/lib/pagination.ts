export const PAGE_SIZES = [10, 25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 10;

export interface Paged<T> {
  rows: T[];
  total: number;
}

/** The inclusive row range Supabase `range()` expects for a 1-based page. */
export function pageRange(page: number, pageSize: number): { from: number; to: number } {
  return { from: (page - 1) * pageSize, to: page * pageSize - 1 };
}

export function totalPages(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}

/**
 * PostgREST answers a page that starts past the end of the list with an error (PGRST103) rather than an empty
 * page. That happens when rows vanish while someone sits on the last page, so it is treated as "no rows here".
 */
export function isRangeNotSatisfiable(error: { code?: string } | null | undefined): boolean {
  return error?.code === 'PGRST103';
}

/**
 * A `%text%` pattern for ilike. `%`, `_` and `\` match literally, and the characters that would break a
 * PostgREST or-filter (comma and parentheses) become spaces. Returns null for a blank search.
 */
export function likePattern(input: string): string | null {
  const cleaned = input
    .replace(/[,()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned === '') return null;
  const escaped = cleaned.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
  return `%${escaped}%`;
}
