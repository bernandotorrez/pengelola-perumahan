import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

export type BillRow = Database['public']['Tables']['bills']['Row'];
export type BillingRateRow = Database['public']['Tables']['billing_rates']['Row'];
export type BillStatus = Database['public']['Enums']['bill_status'];
export type PaymentRow = Database['public']['Tables']['payments']['Row'];
export type ReceiptRow = Database['public']['Tables']['receipts']['Row'];

export interface UnitOption {
  id: string;
  label: string;
  rt_id: string;
}

export interface UnitBalanceSummary {
  unit_id: string;
  unpaid_count: number;
  unpaid_total: number;
  pending_total: number;
  waiver_pending_total: number;
  credit_balance: number;
}

export interface ResidentPaymentItem extends PaymentRow {
  receipt: Pick<ReceiptRow, 'id' | 'number' | 'public_code' | 'voided_at'> | null;
}

export async function listMyBillingUnits(): Promise<UnitOption[]> {
  const { data, error } = await supabase.from('units').select('id, label, rt_id').order('label');
  if (error) throw error;
  return data ?? [];
}

export async function getUnitBalance(unitId: string): Promise<UnitBalanceSummary> {
  const { data, error } = await supabase.rpc('get_unit_balance', { p_unit_id: unitId });
  if (error) throw error;
  return data as unknown as UnitBalanceSummary;
}

export async function listUnitBills(unitId: string): Promise<BillRow[]> {
  const { data, error } = await supabase
    .from('bills')
    .select('*')
    .eq('unit_id', unitId)
    .order('period', { ascending: false, nullsFirst: false })
    .order('due_date', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function listUnitPayments(unitId: string): Promise<ResidentPaymentItem[]> {
  const { data, error } = await supabase
    .from('payments')
    .select('*, receipts(id, number, public_code, voided_at)')
    .eq('unit_id', unitId)
    .order('created_at', { ascending: false });
  if (error) throw error;

  type JoinedPayment = PaymentRow & {
    receipts?: Array<Pick<ReceiptRow, 'id' | 'number' | 'public_code' | 'voided_at'>> | Pick<ReceiptRow, 'id' | 'number' | 'public_code' | 'voided_at'> | null;
  };
  return ((data ?? []) as unknown as JoinedPayment[]).map((row) => {
    const rec = Array.isArray(row.receipts) ? (row.receipts[0] ?? null) : (row.receipts ?? null);
    return {
      ...row,
      receipt: rec,
    };
  });
}

export async function cancelPendingPayment(paymentId: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_payment', { p_payment_id: paymentId });
  if (error) throw error;
}

export async function listDestinationCashAccounts() {
  const { data, error } = await supabase
    .from('cash_accounts')
    .select('id, name, type, bank_name, account_number, account_holder, is_payment_destination')
    .eq('is_active', true)
    .eq('is_payment_destination', true)
    .order('name');
  if (error) throw error;
  return data ?? [];
}

export async function getPaymentSettings() {
  const { data, error } = await supabase
    .from('estate_settings')
    .select('default_payment_cash_account_id, unique_code_enabled, ipl_due_day')
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function createAdvanceBills(unitId: string, months: number): Promise<BillRow[]> {
  const { data, error } = await supabase.rpc('create_advance_bills', {
    p_unit_id: unitId,
    p_months: months,
  });
  if (error) throw error;
  return data ?? [];
}

export async function uploadPaymentProof(
  estateId: string,
  unitId: string,
  paymentId: string,
  file: File,
): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
  const path = `${estateId}/${unitId}/${paymentId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('payment-proofs').upload(path, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function submitPayment(input: {
  paymentId: string;
  unitId: string;
  billIds: string[];
  amount: number;
  transferDate: string;
  senderBank?: string;
  proofPaths: string[];
  cashAccountId?: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc('submit_payment', {
    p_payment_id: input.paymentId,
    p_unit_id: input.unitId,
    p_bill_ids: input.billIds,
    p_amount: input.amount,
    p_transfer_date: input.transferDate,
    p_sender_bank: input.senderBank?.trim() || undefined,
    p_proof_paths: input.proofPaths,
    p_cash_account_id: input.cashAccountId || undefined,
  });
  if (error) throw error;
  return data;
}

export async function listBillingRates(): Promise<BillingRateRow[]> {
  const { data, error } = await supabase
    .from('billing_rates')
    .select('*')
    .order('effective_from', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function setBillingRate(input: {
  amount: number;
  effectiveFrom: string;
  note?: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc('set_billing_rate', {
    p_amount: input.amount,
    p_effective_from: input.effectiveFrom,
    p_note: input.note?.trim() || undefined,
  });
  if (error) throw error;
  return data;
}

export async function generateMonthlyBills(estateId: string, period: string): Promise<number> {
  const { data, error } = await supabase.rpc('generate_monthly_bills', {
    p_estate_id: estateId,
    p_period: period,
  });
  if (error) throw error;
  return data;
}

export interface AdminBillItem extends BillRow {
  unit_label: string;
  rt_number: number;
}

export async function listAdminBills(filters?: {
  status?: BillStatus | 'all';
  period?: string;
}): Promise<AdminBillItem[]> {
  let query = supabase
    .from('bills')
    .select('*, units!inner(label), rts!inner(number)')
    .order('period', { ascending: false, nullsFirst: false })
    .order('due_date', { ascending: false })
    .limit(300);

  if (filters?.status && filters.status !== 'all') {
    query = query.eq('status', filters.status);
  }
  if (filters?.period) {
    query = query.eq('period', filters.period);
  }

  const { data, error } = await query;
  if (error) throw error;

  type JoinedBill = BillRow & { units?: { label: string } | null; rts?: { number: number } | null };
  return ((data ?? []) as unknown as JoinedBill[]).map((row) => ({
    ...row,
    unit_label: row.units?.label ?? '',
    rt_number: row.rts?.number ?? 0,
  }));
}
