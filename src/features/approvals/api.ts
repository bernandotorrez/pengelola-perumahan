import { supabase } from '@/lib/supabase';

export type ApprovalSubject = 'cash_expense' | 'bill_waiver' | 'receipt_void' | 'levy_publish' | 'asset_loan';
export type ApproverRole = 'ketua_rw' | 'sekretaris' | 'bendahara' | 'super_admin';

/** One amount range of a process and the approvers it needs, in order. No levels = no approval. */
export interface ApprovalRange {
  amount_from: number;
  amount_to: number | null;
  levels: ApproverRole[];
}

export interface ApprovalMatrixSubject {
  is_default: boolean;
  ranges: ApprovalRange[];
}

export type ApprovalMatrix = Record<ApprovalSubject, ApprovalMatrixSubject>;

export interface PendingApproval {
  id: string;
  subject: 'receipt_void' | 'levy_publish';
  title: string;
  detail: string;
  amount: number;
  level_done: number;
  next_role: ApproverRole | null;
  requested_by_name: string;
  created_at: string;
  can_decide: boolean;
  mine: boolean;
}

export async function getApprovalMatrix(): Promise<ApprovalMatrix> {
  const { data, error } = await supabase.rpc('get_approval_matrix');
  if (error) throw error;
  return data as unknown as ApprovalMatrix;
}

export async function setApprovalRules(subject: ApprovalSubject, ranges: ApprovalRange[]): Promise<void> {
  const { error } = await supabase.rpc('set_approval_rules', {
    p_subject: subject,
    p_rows: ranges as unknown as never,
  });
  if (error) throw error;
}

export async function resetApprovalRules(subject: ApprovalSubject): Promise<void> {
  const { error } = await supabase.rpc('reset_approval_rules', { p_subject: subject });
  if (error) throw error;
}

export async function listPendingApprovals(): Promise<PendingApproval[]> {
  const { data, error } = await supabase.rpc('list_pending_approvals');
  if (error) throw error;
  return (data ?? []) as unknown as PendingApproval[];
}

export async function decideApprovalRequest(
  requestId: string,
  decision: 'approve' | 'reject',
  reason?: string,
): Promise<void> {
  const { error } = await supabase.rpc('decide_approval_request', {
    p_request_id: requestId,
    p_decision: decision,
    p_reason: reason?.trim() || undefined,
  });
  if (error) throw error;
}

export async function cancelApprovalRequest(requestId: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_approval_request', { p_request_id: requestId });
  if (error) throw error;
}
