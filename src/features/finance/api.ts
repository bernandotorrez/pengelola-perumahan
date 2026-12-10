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

export type CashTransactionRow = Database['public']['Tables']['cash_transactions']['Row'];

export interface CashTransactionItem extends CashTransactionRow {
  account_name: string;
  category_name: string;
}

export async function listCashTransactions(filters?: {
  cashAccountId?: string;
  status?: string;
}): Promise<CashTransactionItem[]> {
  let query = supabase
    .from('cash_transactions')
    .select('*, cash_accounts!inner(name), cash_categories!inner(name)')
    .order('trx_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(200);

  if (filters?.cashAccountId && filters.cashAccountId !== 'all') {
    query = query.eq('cash_account_id', filters.cashAccountId);
  }
  if (filters?.status && filters.status !== 'all') {
    query = query.eq('status', filters.status as CashTransactionRow['status']);
  }

  const { data, error } = await query;
  if (error) throw error;

  type JoinedTx = CashTransactionRow & {
    cash_accounts?: { name: string } | null;
    cash_categories?: { name: string } | null;
  };
  return ((data ?? []) as unknown as JoinedTx[]).map((row) => ({
    ...row,
    account_name: row.cash_accounts?.name ?? '',
    category_name: row.cash_categories?.name ?? '',
  }));
}

export async function uploadCashTxAttachment(estateId: string, file: File): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() || 'bin';
  const path = `${estateId}/cash-tx/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('documents').upload(path, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function recordCashTransaction(input: {
  cashAccountId: string;
  categoryId: string;
  direction: CashDirection;
  amount: number;
  trxDate: string;
  description: string;
  attachmentPaths?: string[];
}): Promise<string> {
  const { data, error } = await supabase.rpc('record_cash_transaction', {
    p_cash_account_id: input.cashAccountId,
    p_category_id: input.categoryId,
    p_direction: input.direction,
    p_amount: input.amount,
    p_trx_date: input.trxDate,
    p_description: input.description,
    p_attachment_paths: input.attachmentPaths ?? [],
  });
  if (error) throw error;
  return data;
}

export async function decideCashTransaction(
  id: string,
  approve: boolean,
  note?: string,
): Promise<void> {
  if (approve) {
    const { error } = await supabase.rpc('approve_cash_transaction', {
      p_id: id,
      p_note: note?.trim() || undefined,
    });
    if (error) throw error;
    return;
  }
  const { error } = await supabase.rpc('reject_cash_transaction', {
    p_id: id,
    p_note: note?.trim() || 'Ditolak Ketua RW',
  });
  if (error) throw error;
}

export async function voidCashTransaction(id: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('void_cash_transaction', {
    p_id: id,
    p_reason: reason,
  });
  if (error) throw error;
}

export async function transferBetweenCashAccounts(input: {
  fromId: string;
  toId: string;
  amount: number;
  trxDate: string;
  note?: string;
}): Promise<void> {
  const { error } = await supabase.rpc('transfer_between_cash_accounts', {
    p_from: input.fromId,
    p_to: input.toId,
    p_amount: input.amount,
    p_date: input.trxDate,
    p_note: input.note?.trim() || undefined,
  });
  if (error) throw error;
}
