import type { Database } from '@/lib/database.types';
import { isRangeNotSatisfiable, pageRange, type Paged } from '@/lib/pagination';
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
  forIpl: boolean;
  forLevy: boolean;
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
        for_ipl: input.forIpl,
        for_levy: input.forLevy,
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
    for_ipl: input.forIpl,
    for_levy: input.forLevy,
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

/** Deletes an account that holds nothing; the server refuses one with a balance, transactions or a place in the settings. */
export async function deleteCashAccount(accountId: string) {
  const { error } = await supabase.rpc('delete_cash_account', { p_account_id: accountId });
  if (error) throw error;
}

export async function updateFinanceSettings(patch: {
  ipl_due_day?: number;
  ipl_issue_day?: number;
  ipl_auto_issue?: boolean;
  installments_enabled?: boolean;
  installment_min_amount?: number;
  installment_max_count?: number;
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

export interface CashTxFilters {
  cashAccountId?: string;
  status?: string;
}

/** One page of the cash book, newest first. 'all' (or nothing) means no filter. */
export async function listCashTransactionsPage(
  filters: CashTxFilters,
  page: number,
  pageSize: number,
): Promise<Paged<CashTransactionItem>> {
  const { from, to } = pageRange(page, pageSize);
  let query = supabase
    .from('cash_transactions')
    .select('*, cash_accounts!inner(name), cash_categories!inner(name)', { count: 'exact' })
    .order('trx_date', { ascending: false })
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .range(from, to);

  if (filters.cashAccountId && filters.cashAccountId !== 'all') {
    query = query.eq('cash_account_id', filters.cashAccountId);
  }
  if (filters.status && filters.status !== 'all') {
    query = query.eq('status', filters.status as CashTransactionRow['status']);
  }

  const { data, error, count } = await query;
  if (error) {
    if (isRangeNotSatisfiable(error)) return { rows: [], total: 0 };
    throw error;
  }

  type JoinedTx = CashTransactionRow & {
    cash_accounts?: { name: string } | null;
    cash_categories?: { name: string } | null;
  };
  const rows = ((data ?? []) as unknown as JoinedTx[]).map((row) => ({
    ...row,
    account_name: row.cash_accounts?.name ?? '',
    category_name: row.cash_categories?.name ?? '',
  }));
  return { rows, total: count ?? 0 };
}

export interface CashTxSummary {
  in_total: number;
  out_total: number;
  pending_count: number;
}

/** Card figures over every transaction that matches the filters (not just the page on screen). */
export async function getCashTxSummary(filters: CashTxFilters): Promise<CashTxSummary> {
  const { data, error } = await supabase.rpc('get_cash_tx_summary', {
    p_account: filters.cashAccountId && filters.cashAccountId !== 'all' ? filters.cashAccountId : undefined,
    p_status: filters.status && filters.status !== 'all' ? filters.status : undefined,
  });
  if (error) throw error;
  return data as unknown as CashTxSummary;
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
    p_note: note?.trim() || 'Ditolak penyetuju',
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

export interface FinancePeriodPreview {
  period: string;
  is_closed: boolean;
  pending_payments_count: number;
  pending_cash_tx_count: number;
  accounts: Array<{
    cash_account_id: string;
    name: string;
    type: CashAccountType;
    opening_balance: number;
    total_in: number;
    total_out: number;
    closing_balance: number;
  }>;
}

export interface FinanceReportData {
  meta: {
    estate_name: string;
    address: string | null;
    city: string | null;
    period: string;
    from_date: string;
    to_date: string;
    treasurer_name: string;
    rw_chair_name: string;
    is_closed: boolean;
  };
  cash_flow: FinancePeriodPreview['accounts'];
  by_category: Array<{
    direction: CashDirection;
    category_name: string;
    is_reclassification: boolean;
    total: number;
  }>;
  daily_ledger: Array<{
    id: string;
    trx_date: string;
    account_name: string;
    category_name: string;
    direction: CashDirection;
    amount: number;
    description: string;
    is_reclassification: boolean;
  }>;
  ipl_recap: Array<{
    rt_number: number;
    block_code: string;
    billable_units: number;
    paid_units: number;
    pending_units: number;
    unpaid_units: number;
    billed_amount: number;
    collected_amount: number;
    compliance_percent: number;
  }>;
  arrears: Array<{
    unit_label: string;
    rt_number: number;
    months_unpaid: number;
    total_arrears: number;
  }>;
  levies_recap: Array<{
    id: string;
    name: string;
    due_date: string;
    amount_per_unit: number;
    total_bills: number;
    paid_bills: number;
    collected_amount: number;
  }>;
}

export async function previewFinancePeriod(period: string): Promise<FinancePeriodPreview> {
  const { data, error } = await supabase.rpc('preview_finance_period', { p_period: period });
  if (error) throw error;
  return data as unknown as FinancePeriodPreview;
}

export async function closeFinancePeriod(
  period: string,
  documentId?: string | null,
): Promise<string> {
  const { data, error } = await supabase.rpc('close_finance_period', {
    p_period: period,
    p_document_id: documentId ?? undefined,
  });
  if (error) throw error;
  return data;
}

export async function getFinanceReportData(
  period: string,
  fromDate?: string,
  toDate?: string,
): Promise<FinanceReportData> {
  const { data, error } = await supabase.rpc('get_finance_report_data', {
    p_period: period,
    p_from: fromDate || undefined,
    p_to: toDate || undefined,
  });
  if (error) throw error;
  return data as unknown as FinanceReportData;
}

export interface ResidentCashSummary {
  balances: Array<{
    cash_account_id: string;
    name: string;
    type: CashAccountType;
    balance: number;
  }>;
  monthly_trend: Array<{
    period: string;
    total_in: number;
    total_out: number;
  }>;
  by_category: Array<{
    direction: CashDirection;
    category_name: string;
    total: number;
  }>;
  expenses: Array<{
    id: string;
    trx_date: string;
    category_name: string;
    description: string;
    amount: number;
  }>;
}

export async function getResidentCashSummary(
  fromDate: string,
  toDate: string,
): Promise<ResidentCashSummary> {
  const { data, error } = await supabase.rpc('get_cash_summary', {
    p_from: fromDate,
    p_to: toDate,
  });
  if (error) throw error;
  return data as unknown as ResidentCashSummary;
}

export interface ComplianceDashboardData {
  period: string;
  kpi: {
    billable_units: number;
    paid_units: number;
    pending_units: number;
    unpaid_units: number;
    billed_amount: number;
    collected_amount: number;
    compliance_percent: number;
    pending_payments: number;
    arrears_amount: number;
    three_month_arrears: number;
  };
  trend_12m: Array<{
    period: string;
    billable_units: number;
    paid_units: number;
    collected_amount: number;
    compliance_percent: number;
  }>;
  heatmap: Array<{
    block_id: string;
    block_code: string;
    sort_order: number;
    period: string;
    billable_units: number;
    paid_units: number;
    compliance_percent: number | null;
  }>;
  per_rt: Array<{
    rt_id: string;
    rt_number: number;
    billable_units: number;
    paid_units: number;
    pending_units: number;
    unpaid_units: number;
    billed_amount: number;
    collected_amount: number;
    compliance_percent: number;
  }>;
  per_block: Array<{
    block_id: string;
    block_code: string;
    rt_number: number;
    billable_units: number;
    paid_units: number;
    pending_units: number;
    unpaid_units: number;
    billed_amount: number;
    collected_amount: number;
    compliance_percent: number;
  }>;
}

export interface ArrearItem {
  unit_id: string;
  unit_label: string;
  rt_number: number;
  billing_party: 'owner' | 'tenant';
  responsible_name: string;
  months_unpaid: number;
  total_arrears: number;
  last_paid_period: string | null;
}

export async function getComplianceDashboard(
  period: string,
  rtId?: string,
  blockId?: string,
): Promise<ComplianceDashboardData> {
  const { data, error } = await supabase.rpc('get_compliance_dashboard', {
    p_period: period,
    p_rt_id: rtId && rtId !== 'all' ? rtId : undefined,
    p_block_id: blockId && blockId !== 'all' ? blockId : undefined,
  });
  if (error) throw error;
  return data as unknown as ComplianceDashboardData;
}

export const arrearsPageSize = 20;
export type ArrearsFilters = {
  minMonths: number;
  rtId: string;
  blockId: string;
  status: 'all' | 'unpaid' | 'pending_verification';
  period: string;
};

export async function getArrearsList(
  filters: ArrearsFilters,
  cursor?: string,
  limit = arrearsPageSize + 1,
): Promise<ArrearItem[]> {
  const { data, error } = await supabase.rpc('get_arrears', {
    p_min_months: filters.minMonths,
    p_rt_id: filters.rtId === 'all' ? undefined : filters.rtId,
    p_block_id: filters.blockId === 'all' ? undefined : filters.blockId,
    p_status: filters.status === 'all' ? undefined : filters.status,
    p_period: filters.period,
    p_cursor: cursor,
    p_limit: limit,
  });
  if (error) throw error;
  return (data as unknown as ArrearItem[]) ?? [];
}

export async function sendPaymentReminders(unitIds: string[]): Promise<number> {
  const { data, error } = await supabase.rpc('send_payment_reminders', {
    p_unit_ids: unitIds,
  });
  if (error) throw error;
  return data;
}
