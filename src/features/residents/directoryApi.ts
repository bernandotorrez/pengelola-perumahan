import { pageRange, type Paged } from '@/lib/pagination';
import { supabase } from '@/lib/supabase';

export interface DirectoryResidentRow {
  resident_id: string;
  household_id: string;
  rt_id: string;
  rt_number: number;
  unit_label: string;
  occupancy: string;
  household_status: string;
  full_name: string;
  relationship: string;
  gender: string | null;
  residency_status: string;
  phone: string | null;
  occupation: string | null;
}

export interface DirectoryFilters {
  rtId?: string;
  status?: string;
  search?: string;
}

export interface DirectorySummary {
  residents: number;
  households: number;
  verified: number;
  pending: number;
}

/** The export reads the list in chunks of this size, at most this many times (10.000 rows). */
export const EXPORT_CHUNK = 500;
export const EXPORT_MAX_CHUNKS = 20;

async function readChunk(
  filters: DirectoryFilters,
  limit: number,
  offset: number,
): Promise<{ rows: DirectoryResidentRow[]; total: number }> {
  const { data, error } = await supabase.rpc('list_resident_directory', {
    p_rt_id: filters.rtId,
    p_status: filters.status,
    p_search: filters.search,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw error;
  const list = data ?? [];
  const total = list[0] ? Number(list[0].total_count) : 0;
  const rows = list.map((row) => {
    const { total_count: _count, ...rest } = row;
    return rest as DirectoryResidentRow;
  });
  return { rows, total };
}

/** One page of residents, filtered and searched on the server (RLS decides which residents exist for the caller). */
export async function listResidentDirectoryPage(
  filters: DirectoryFilters,
  page: number,
  pageSize: number,
): Promise<Paged<DirectoryResidentRow>> {
  return readChunk(filters, pageSize, pageRange(page, pageSize).from);
}

export async function getResidentDirectorySummary(): Promise<DirectorySummary> {
  const { data, error } = await supabase.rpc('get_resident_directory_summary');
  if (error) throw error;
  return data as unknown as DirectorySummary;
}

/** Every resident that matches, for the Excel export: up to 20 chunks of 500, and whether it was cut short. */
export async function listAllResidentDirectory(
  filters: DirectoryFilters,
): Promise<{ rows: DirectoryResidentRow[]; truncated: boolean }> {
  const rows: DirectoryResidentRow[] = [];
  for (let chunk = 0; chunk < EXPORT_MAX_CHUNKS; chunk += 1) {
    const part = await readChunk(filters, EXPORT_CHUNK, chunk * EXPORT_CHUNK);
    rows.push(...part.rows);
    if (rows.length >= part.total) return { rows, truncated: false };
  }
  return { rows, truncated: true };
}
