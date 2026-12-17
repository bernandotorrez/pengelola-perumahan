import type { Database, Tables } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';
import { withAssetPhotos } from './api';

type LoanRpcs = Database['public']['Functions'];
export type AssetLoan = Tables<'asset_loans'>;
export type LoanAction = 'approve' | 'reject' | 'handover' | 'return' | 'cancel';

/** Where a requested loan stands in the approval matrix (only present when the estate has a matrix rule for loans). */
export interface LoanApproval {
  loan_id: string;
  level_done: number;
  next_approvers: Array<{ ref: string; name: string }>;
  can_decide: boolean;
  approved_by_me: boolean;
}

export async function getLoanApprovals(loanIds: string[]): Promise<LoanApproval[]> {
  if (loanIds.length === 0) return [];
  const { data, error } = await supabase.rpc('get_asset_loan_approvals', { p_loan_ids: loanIds });
  if (error) throw error;
  return data as unknown as LoanApproval[];
}

export async function getAssetAvailability(assetId: string, from: string, to: string) {
  const { data, error } = await supabase.rpc('get_asset_availability', {
    p_asset_id: assetId, p_from: from, p_to: to,
  });
  if (error) throw error;
  return data;
}

export async function loadAssetTimezone(estateId: string) {
  const { data, error } = await supabase.from('estates').select('timezone').eq('id', estateId).single();
  if (error) throw error;
  return data.timezone;
}

export async function listLoanEvents(estateId: string) {
  const { data, error } = await supabase.from('events').select('id, title')
    .eq('estate_id', estateId).eq('kind', 'community_activity').eq('status', 'scheduled')
    .gte('end_at', new Date().toISOString()).order('start_at');
  if (error) throw error;
  return data;
}

export async function requestLoan(args: LoanRpcs['request_asset_loan']['Args']) {
  const { data, error } = await supabase.rpc('request_asset_loan', args);
  if (error) throw error;
  return data;
}

export async function listAssetLoans(estateId: string, borrowerId?: string) {
  let query = supabase.from('asset_loans').select('*').eq('estate_id', estateId)
    .order('created_at', { ascending: false });
  if (borrowerId) query = query.eq('borrower_id', borrowerId);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

export async function listAssignedLoans() {
  const { data, error } = await supabase.rpc('list_assigned_asset_loans');
  if (error) throw error;
  return data;
}

export async function listRentalBills(estateId: string, loanIds: string[]) {
  if (!loanIds.length) return [];
  const { data, error } = await supabase.from('bills').select('id, asset_loan_id, amount, status')
    .eq('estate_id', estateId).eq('bill_type', 'asset_rental').in('asset_loan_id', loanIds);
  if (error) throw error;
  return data;
}

export async function listLoanDisplayNames(userIds: string[]) {
  if (!userIds.length) return [];
  const chunks: string[][] = [];
  for (let i = 0; i < userIds.length; i += 200) chunks.push(userIds.slice(i, i + 200));
  const responses = await Promise.all(
    chunks.map((ids) => supabase.rpc('get_display_names', { p_user_ids: ids })),
  );
  return responses.flatMap(({ data, error }) => {
    if (error) throw error;
    return data;
  });
}

export async function updateLoan(
  estateId: string,
  loanId: string,
  action: LoanAction,
  form: { text: string; condition: AssetLoan['handover_condition']; files: File[] },
) {
  if (action === 'cancel') {
    const { error } = await supabase.rpc('cancel_asset_loan', { p_loan_id: loanId });
    if (error) throw error;
    return;
  }

  if (action === 'approve' || action === 'reject') {
    const { error } = await supabase.rpc('decide_asset_loan', {
      p_loan_id: loanId, p_decision: action, p_reason: form.text || undefined,
    });
    if (error) throw error;
    return;
  }

  const condition = form.condition;
  if (!condition) throw new Error('Missing asset condition');

  await withAssetPhotos(`${estateId}/asset-loans/${loanId}`, form.files, async (paths) => {
    const { error } = await supabase.rpc(action === 'handover' ? 'handover_asset' : 'return_asset', {
      p_loan_id: loanId,
      p_condition: condition,
      p_photo_paths: paths,
      p_note: form.text || undefined,
    });
    if (error) throw error;
  });
}
