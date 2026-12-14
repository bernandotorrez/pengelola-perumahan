import type { Database } from '@/lib/database.types';
import { AppError } from '@/lib/errors';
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
