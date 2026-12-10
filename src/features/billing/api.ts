import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

export type BillRow = Database['public']['Tables']['bills']['Row'];
export type BillingRateRow = Database['public']['Tables']['billing_rates']['Row'];
export type BillStatus = Database['public']['Enums']['bill_status'];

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
