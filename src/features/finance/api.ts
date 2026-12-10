import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

export type CashAccountRow = Database['public']['Tables']['cash_accounts']['Row'];
export type CashBalanceRow = Database['public']['Views']['v_cash_balances']['Row'];
export type CashCategoryRow = Database['public']['Tables']['cash_categories']['Row'];
export type EstateSettingsRow = Database['public']['Tables']['estate_settings']['Row'];
export type CashAccountType = Database['public']['Enums']['cash_account_type'];
export type CashDirection = Database['public']['Enums']['cash_direction'];

export async function listCashAccounts(): Promise<CashAccountRow[]> {
  const { data, error } = await supabase
    .from('cash_accounts')
    .select('*')
    .order('is_active', { ascending: false })
    .order('name');
  if (error) throw error;
  return data ?? [];
}

export async function listCashBalances(): Promise<CashBalanceRow[]> {
  const { data, error } = await supabase.from('v_cash_balances').select('*').order('name');
  if (error) throw error;
  return data ?? [];
}

export async function listCashCategories(): Promise<CashCategoryRow[]> {
  const { data, error } = await supabase
    .from('cash_categories')
    .select('*')
    .order('direction')
    .order('sort_order')
    .order('name');
  if (error) throw error;
  return data ?? [];
}

export async function getFinanceSettings(): Promise<EstateSettingsRow | null> {
  const { data, error } = await supabase.from('estate_settings').select('*').maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveCashAccount(input: {
  id?: string;
  estateId: string;
  name: string;
  type: CashAccountType;
  bankName?: string | null;
  accountNumber?: string | null;
  accountHolder?: string | null;
  isPaymentDestination: boolean;
  openingBalance: number;
  openingDate: string;
  isActive: boolean;
}) {
  if (input.id) {
    const { error } = await supabase
      .from('cash_accounts')
      .update({
        name: input.name.trim(),
        type: input.type,
        bank_name: input.type === 'bank' ? input.bankName?.trim() || null : null,
        account_number: input.type === 'bank' ? input.accountNumber?.trim() || null : null,
        account_holder: input.type === 'bank' ? input.accountHolder?.trim() || null : null,
        is_payment_destination: input.isPaymentDestination,
        is_active: input.isActive,
      })
      .eq('id', input.id);
    if (error) throw error;
    return;
  }

  const { error } = await supabase.from('cash_accounts').insert({
    estate_id: input.estateId,
    name: input.name.trim(),
    type: input.type,
    bank_name: input.type === 'bank' ? input.bankName?.trim() || null : null,
    account_number: input.type === 'bank' ? input.accountNumber?.trim() || null : null,
    account_holder: input.type === 'bank' ? input.accountHolder?.trim() || null : null,
    is_payment_destination: input.isPaymentDestination,
    opening_balance: input.openingBalance,
    opening_date: input.openingDate,
    is_active: input.isActive,
  });
  if (error) throw error;
}

export async function createCashCategory(input: {
  estateId: string;
  direction: CashDirection;
  name: string;
}) {
  const { error } = await supabase.from('cash_categories').insert({
    estate_id: input.estateId,
    direction: input.direction,
    name: input.name.trim(),
    is_system: false,
    sort_order: 50,
  });
  if (error) throw error;
}

export async function toggleCashCategoryActive(id: string, isActive: boolean) {
  const { error } = await supabase
    .from('cash_categories')
    .update({ is_active: isActive })
    .eq('id', id);
  if (error) throw error;
}

export async function updateFinanceSettings(patch: {
  ipl_due_day?: number;
  unique_code_enabled?: boolean;
  late_fee_enabled?: boolean;
  late_fee_amount?: number;
  expense_approval_threshold?: number;
  default_payment_cash_account_id?: string | null;
}) {
  const { error } = await supabase.rpc('update_finance_settings', {
    p_patch: patch,
  });
  if (error) throw error;
}
