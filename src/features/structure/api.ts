import type { Database } from '@/lib/database.types';
import { AppError } from '@/lib/errors';
import { isRangeNotSatisfiable, likePattern, pageRange, type Paged } from '@/lib/pagination';
import { supabase } from '@/lib/supabase';
import type { UnitImportRow } from './csvImport';

export type RtRow = Database['public']['Tables']['rts']['Row'];
export type BlockRow = Database['public']['Tables']['blocks']['Row'];
export type UnitRow = Database['public']['Tables']['units']['Row'];

export async function listRts(): Promise<RtRow[]> {
  const { data, error } = await supabase.from('rts').select('*').order('number');
  if (error) throw error;
  return data ?? [];
}

export async function createRt(estateId: string, number: number, name: string | null) {
  const { error } = await supabase.from('rts').insert({ estate_id: estateId, number, name });
  if (error) throw error;
}

export async function renameRt(rtId: string, name: string | null) {
  const { error } = await supabase.rpc('update_rt', { p_rt_id: rtId, p_name: name ?? '' });
  if (error) throw error;
}

export async function setRtActive(rtId: string, active: boolean) {
  const { error } = await supabase.rpc('set_rt_active', { p_rt_id: rtId, p_active: active });
  if (error) throw error;
}

/** Moves a block, its houses and its current households to another RT. Returns how many houses moved. */
export async function moveBlockToRt(blockId: string, rtId: string): Promise<number> {
  const { data, error } = await supabase.rpc('move_block_to_rt', {
    p_block_id: blockId,
    p_rt_id: rtId,
  });
  if (error) throw error;
  return data;
}

export async function listBlocks(): Promise<BlockRow[]> {
  const { data, error } = await supabase
    .from('blocks')
    .select('*')
    .order('sort_order')
    .order('code');
  if (error) throw error;
  return data ?? [];
}

export async function createBlock(
  estateId: string,
  rtId: string,
  code: string,
  name: string | null,
) {
  const { error } = await supabase
    .from('blocks')
    .insert({ estate_id: estateId, rt_id: rtId, code: code.toUpperCase(), name });
  if (error) throw error;
}

export async function listUnits(): Promise<UnitRow[]> {
  const { data, error } = await supabase.from('units').select('*').order('label');
  if (error) throw error;
  return data ?? [];
}

/** One page of houses, filtered and searched on the server. */
export async function listUnitsPage(input: {
  rtId?: string;
  search?: string;
  page: number;
  pageSize: number;
}): Promise<Paged<UnitRow>> {
  const { from, to } = pageRange(input.page, input.pageSize);
  let query = supabase.from('units').select('*', { count: 'exact' });
  if (input.rtId) query = query.eq('rt_id', input.rtId);
  const pattern = likePattern(input.search ?? '');
  if (pattern) query = query.ilike('label', pattern);
  const { data, error, count } = await query.order('label').order('id').range(from, to);
  if (error) {
    if (isRangeNotSatisfiable(error)) return { rows: [], total: 0 };
    throw error;
  }
  return { rows: data ?? [], total: count ?? 0 };
}

/** House totals for the whole estate (the cards and the tab label), independent of the page and filters. */
export async function getUnitCounts(): Promise<{ total: number; billable: number }> {
  const [all, billable] = await Promise.all([
    supabase.from('units').select('id', { count: 'exact', head: true }),
    supabase.from('units').select('id', { count: 'exact', head: true }).eq('is_billable', true),
  ]);
  if (all.error) throw all.error;
  if (billable.error) throw billable.error;
  return { total: all.count ?? 0, billable: billable.count ?? 0 };
}

export interface EstatePlan {
  /** Homes the plan allows; null when the estate has no limit. */
  maxHomes: number | null;
  unitsCount: number;
  /** Smallest plan that would hold one more home; null above the largest plan. */
  nextTier: number | null;
}

export async function getEstatePlan(): Promise<EstatePlan> {
  const { data, error } = await supabase.rpc('get_estate_plan');
  if (error) throw error;
  const row = (data ?? {}) as Record<string, unknown>;
  return {
    maxHomes: typeof row.max_homes === 'number' ? row.max_homes : null,
    unitsCount: Number(row.units_count ?? 0),
    nextTier: typeof row.next_tier === 'number' ? row.next_tier : null,
  };
}

export async function createUnit(input: {
  estateId: string;
  blockId: string;
  rtId: string;
  blockCode: string;
  number: string;
  occupancyStatus: Database['public']['Enums']['occupancy_status'];
  billingParty: Database['public']['Enums']['billing_party'];
  isBillable: boolean;
}) {
  const normalized = input.number.trim().toUpperCase();
  const blockPrefix = `${input.blockCode}-`;
  const number = normalized.startsWith(blockPrefix)
    ? normalized.slice(blockPrefix.length)
    : normalized;
  if (!/^[0-9]{1,4}[A-Z]?$/.test(number)) {
    throw new AppError('INVALID_UNIT_NUMBER', 'structure.invalid_unit_number');
  }

  const { error } = await supabase.from('units').insert({
    estate_id: input.estateId,
    block_id: input.blockId,
    rt_id: input.rtId,
    number,
    label: `${blockPrefix}${number}`,
    occupancy_status: input.occupancyStatus,
    billing_party: input.billingParty,
    is_billable: input.isBillable,
  });
  if (error) throw error;
}

export async function updateUnit(
  unitId: string,
  patch: {
    occupancy_status?: Database['public']['Enums']['occupancy_status'];
    billing_party?: Database['public']['Enums']['billing_party'];
    is_billable?: boolean;
  },
) {
  const { error } = await supabase.from('units').update(patch).eq('id', unitId);
  if (error) throw error;
}

export async function bulkImportUnits(rows: UnitImportRow[]) {
  const { data, error } = await supabase.rpc('bulk_import_units', {
    p_rows:
      rows as unknown as Database['public']['Functions']['bulk_import_units']['Args']['p_rows'],
  });
  if (error) throw error;
  return data as { rts_created: number; blocks_created: number; units_upserted: number };
}

export async function generateUnitInviteCode(unitId: string): Promise<string> {
  const { data, error } = await supabase.rpc('generate_unit_invite_code', {
    p_unit_id: unitId,
  });
  if (error) throw error;
  return data;
}

export interface RedeemInviteResult {
  ok: boolean;
  error?: string;
  unit_id?: string;
  unit_label?: string;
  rt_number?: number;
  has_active_household?: boolean;
}

export async function redeemUnitInviteCode(code: string): Promise<RedeemInviteResult> {
  const { data, error } = await supabase.rpc('redeem_unit_invite_code', {
    p_code: code,
  });
  if (error) throw error;
  return data as unknown as RedeemInviteResult;
}

export async function listMyUnitClaims() {
  const { data, error } = await supabase.rpc('list_my_unit_claims');
  if (error) throw error;
  return data ?? [];
}
