import type { Database } from '@/lib/database.types';
import { isRangeNotSatisfiable, likePattern, pageRange, type Paged } from '@/lib/pagination';
import { supabase } from '@/lib/supabase';
import { installmentPositions, type HistoryAllocation, type InstallmentPosition } from './installments';

export type BillRow = Database['public']['Tables']['bills']['Row'];
export type BillingRateRow = Database['public']['Tables']['billing_rates']['Row'];
export type BillingComponentRow = Database['public']['Tables']['billing_components']['Row'];
export type BillItemRow = Database['public']['Tables']['bill_items']['Row'];
export type ExemptionRow = Database['public']['Tables']['unit_component_exemptions']['Row'];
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
  remaining_total?: number;
  installment_bill_count?: number;
  paid_in_installments_total?: number;
}

export interface PaymentInstallment extends InstallmentPosition {
  /** Month or name of the bill, e.g. "IPL 2026-12". */
  label: string;
}

export interface ResidentPaymentItem extends PaymentRow {
  receipt: Pick<ReceiptRow, 'id' | 'number' | 'public_code' | 'voided_at'> | null;
  installments: PaymentInstallment[];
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
  const rows = (data ?? []) as unknown as JoinedPayment[];

  // Where each payment sits in its bill's installments (every payment toward a bill belongs to the same unit).
  const allocationsByPayment = new Map<string, HistoryAllocation[]>();
  const billInfo: Record<string, { amount: number; label: string }> = {};
  if (rows.length > 0) {
    const { data: allocs, error: allocError } = await supabase
      .from('payment_allocations')
      .select('payment_id, bill_id, amount, bills(amount, period, description, bill_type)')
      .in('payment_id', rows.map((r) => r.id));
    if (allocError) throw allocError;
    for (const a of (allocs ?? []) as unknown as Array<{
      payment_id: string;
      bill_id: string;
      amount: number;
      bills: { amount: number; period: string | null; description: string | null; bill_type: string } | null;
    }>) {
      if (!a.bills) continue;
      billInfo[a.bill_id] = {
        amount: a.bills.amount,
        label:
          a.bills.bill_type === 'ipl' && a.bills.period
            ? `IPL ${a.bills.period.slice(0, 7)}`
            : (a.bills.description ?? a.bills.bill_type.toUpperCase()),
      };
      allocationsByPayment.set(a.payment_id, [
        ...(allocationsByPayment.get(a.payment_id) ?? []),
        { paymentId: a.payment_id, billId: a.bill_id, amount: a.amount },
      ]);
    }
  }
  const positions = installmentPositions(
    rows,
    [...allocationsByPayment.values()].flat(),
    Object.fromEntries(Object.entries(billInfo).map(([id, b]) => [id, b.amount])),
  );

  return rows.map((row) => {
    const rec = Array.isArray(row.receipts) ? (row.receipts[0] ?? null) : (row.receipts ?? null);
    return {
      ...row,
      receipt: rec,
      installments: (positions.get(row.id) ?? []).map((p) => ({ ...p, label: billInfo[p.billId]?.label ?? '' })),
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

/**
 * The accounts each unpaid bill of a house may be paid to, preferred (main) account first. IPL and incidental levies
 * can be flagged for different accounts, so the payment page offers the accounts that match the selected bills and
 * only lets bills be paid together when some account takes them all.
 */
export async function listBillDestinations(unitId: string): Promise<Map<string, string[]>> {
  const { data, error } = await supabase.rpc('get_bill_destinations', { p_unit_id: unitId });
  if (error) throw error;
  const byBill = new Map<string, string[]>();
  for (const row of data ?? []) {
    if (!row.cash_account_id) continue;
    byBill.set(row.bill_id, [...(byBill.get(row.bill_id) ?? []), row.cash_account_id]);
  }
  return byBill;
}

export async function getPaymentSettings() {
  const { data, error } = await supabase
    .from('estate_settings')
    .select(
      'default_payment_cash_account_id, unique_code_enabled, ipl_due_day, installments_enabled, installment_min_amount, installment_max_count',
    )
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Cancels an advance bill the resident added and has not paid (kept as cancelled, not deleted). */
export async function cancelAdvanceBill(billId: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_advance_bill', { p_bill_id: billId });
  if (error) throw error;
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
  /** Amount per bill when paying part of it; without it each bill is paid for what is still owed. */
  allocations?: Array<{ billId: string; amount: number }>;
  /** How the resident chose to pay a bill in installments. */
  plan?: { mode: 'flexible' | 'fixed'; count?: number };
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
    p_allocations: input.allocations?.map((a) => ({ bill_id: a.billId, amount: a.amount })),
    p_plan: input.plan,
  });
  if (error) throw error;
  return data;
}

export type AiCheckStatus = 'queued' | 'running' | 'valid' | 'review' | 'failed' | 'skipped';

export interface AiCheckSummary {
  status: AiCheckStatus;
  reason: string | null;
  result: Record<string, unknown> | null;
  checked_at: string | null;
  model: string | null;
}

export interface PendingPaymentQueueItem extends PaymentRow {
  ai_check: AiCheckSummary | null;
  unit_label: string;
  rt_id: string;
  rt_number: number;
  payer_name: string;
  allocations: Array<{
    bill_id: string;
    amount: number;
    description: string | null;
    period: string | null;
  }>;
}

export async function listPendingPaymentsQueue(): Promise<PendingPaymentQueueItem[]> {
  const { data, error } = await supabase
    .from('payments')
    .select(
      '*, units!inner(label), rts!inner(number), payment_allocations(bill_id, amount, bills(description, period)), payment_proof_checks(status, reason, result, checked_at, model)',
    )
    .eq('status', 'pending')
    .order('created_at', { ascending: true });
  if (error) throw error;

  type JoinedQueue = PaymentRow & {
    units?: { label: string } | null;
    rts?: { number: number } | null;
    payment_proof_checks?: AiCheckSummary | AiCheckSummary[] | null;
    payment_allocations?: Array<{
      bill_id: string;
      amount: number;
      bills?: { description: string | null; period: string | null } | null;
    }>;
  };
  const rows = (data ?? []) as unknown as JoinedQueue[];

  const submitterIds = Array.from(
    new Set(rows.map((r) => r.submitted_by).filter((id): id is string => Boolean(id))),
  );
  const nameMap = new Map<string, string>();
  if (submitterIds.length > 0) {
    const { data: names } = await supabase.rpc('get_display_names', { p_user_ids: submitterIds });
    for (const row of (names ?? []) as Array<{ user_id: string; full_name: string }>) {
      nameMap.set(row.user_id, row.full_name);
    }
  }

  return rows.map((r) => ({
    ...r,
    unit_label: r.units?.label ?? '',
    rt_number: r.rts?.number ?? 0,
    payer_name: (r.submitted_by && nameMap.get(r.submitted_by)) || 'Warga',
    // One check per payment: PostgREST returns an object (or null), tolerate a one-element array too.
    ai_check: Array.isArray(r.payment_proof_checks)
      ? (r.payment_proof_checks[0] ?? null)
      : (r.payment_proof_checks ?? null),
    allocations: (r.payment_allocations ?? []).map((a) => ({
      bill_id: a.bill_id,
      amount: a.amount,
      description: a.bills?.description ?? null,
      period: a.bills?.period ?? null,
    })),
  }));
}

export async function createPaymentProofSignedUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from('payment-proofs')
    .createSignedUrl(path, 300);
  if (error || !data?.signedUrl) {
    throw error ?? new Error('common.not_found');
  }
  return data.signedUrl;
}

export async function approvePayment(
  paymentId: string,
  allocations?: Array<{ bill_id: string; amount?: number }> | null,
): Promise<ReceiptRow> {
  const { data, error } = await supabase.rpc('approve_payment', {
    p_payment_id: paymentId,
    p_allocations: allocations ?? undefined,
  });
  if (error) throw error;
  return data as unknown as ReceiptRow;
}

export async function rejectPayment(
  paymentId: string,
  reasonCode: string,
  reasonText?: string,
): Promise<void> {
  const { error } = await supabase.rpc('reject_payment', {
    p_payment_id: paymentId,
    p_reason_code: reasonCode,
    p_reason_text: reasonText?.trim() || undefined,
  });
  if (error) throw error;
}

export interface ReceiptSnapshotData {
  estate: string;
  unit_label: string;
  payer_name: string;
  verifier_name: string;
  method: string;
  total: number;
  items: Array<{
    bill_id: string;
    bill_type: string;
    period: string | null;
    label: string;
    amount: number;
    /** Installment facts, present on receipts issued after installments were introduced. */
    bill_amount?: number;
    installment_no?: number;
    remaining?: number;
    is_settled?: boolean;
    components?: Array<{ name: string; amount: number }>;
  }>;
}

export async function getReceiptById(id: string): Promise<ReceiptRow | null> {
  const { data, error } = await supabase
    .from('receipts')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export interface PublicReceiptVerifyResult {
  valid: boolean;
  status: 'valid' | 'void' | 'not_found' | 'rate_limited';
  estate_name?: string;
  number?: string;
  issued_at?: string;
  total?: number;
  unit_label?: string;
  voided_at?: string | null;
  void_reason?: string | null;
}

export async function verifyReceiptPublic(code: string): Promise<PublicReceiptVerifyResult> {
  const { data, error } = await supabase.rpc('verify_receipt_public', {
    p_code: code,
  });
  if (error) throw error;
  return data as unknown as PublicReceiptVerifyResult;
}

export type LevyRow = Database['public']['Functions']['list_admin_levies']['Returns'][number];

export async function listLevies(): Promise<LevyRow[]> {
  const { data, error } = await supabase.rpc('list_admin_levies');
  if (error) throw error;
  return data ?? [];
}

export interface LevyInput {
  name: string;
  description?: string;
  amount: number;
  dueDate: string;
  audienceRtIds?: string[];
  cashAccountId?: string;
}

/** Saves a levy as a draft: nothing is billed and nobody is notified until publishLevy. */
export async function createLevyDraft(input: LevyInput): Promise<string> {
  const { data, error } = await supabase.rpc('create_levy', {
    p_name: input.name,
    p_description: input.description?.trim() || '',
    p_amount: input.amount,
    p_due_date: input.dueDate,
    p_audience_rt_ids: input.audienceRtIds?.length ? input.audienceRtIds : undefined,
    p_cash_account_id: input.cashAccountId || undefined,
  });
  if (error) throw error;
  return data;
}

export async function updateLevy(levyId: string, input: LevyInput): Promise<void> {
  const { error } = await supabase.rpc('update_levy', {
    p_levy_id: levyId,
    p_name: input.name,
    p_description: input.description?.trim() || '',
    p_amount: input.amount,
    p_due_date: input.dueDate,
    p_audience_rt_ids: input.audienceRtIds?.length ? input.audienceRtIds : undefined,
    p_cash_account_id: input.cashAccountId || undefined,
  });
  if (error) throw error;
}

/** Issues the bills of a draft levy and notifies the residents. Returns how many houses were billed. */
export async function publishLevy(levyId: string): Promise<number> {
  const { data, error } = await supabase.rpc('publish_levy', { p_levy_id: levyId });
  if (error) throw error;
  return data;
}

/** Discards a draft (it is kept as archived, never deleted). */
export async function archiveLevy(levyId: string): Promise<void> {
  const { error } = await supabase.rpc('archive_levy', { p_levy_id: levyId });
  if (error) throw error;
}

/** Houses a levy would bill: billable houses, in the chosen RTs or in all of them. */
export async function countBillableUnits(audienceRtIds: string[] | null): Promise<number> {
  let query = supabase.from('units').select('id', { count: 'exact', head: true }).eq('is_billable', true);
  if (audienceRtIds && audienceRtIds.length > 0) query = query.in('rt_id', audienceRtIds);
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

export async function recordCashPayment(input: {
  unitId: string;
  billIds: string[];
  amount: number;
  cashAccountId: string;
  note?: string;
  /** Amount per bill when paying part of it; without it each bill is paid for what is still owed. */
  allocations?: Array<{ billId: string; amount: number }>;
}): Promise<ReceiptRow> {
  const { data, error } = await supabase.rpc('record_cash_payment', {
    p_unit_id: input.unitId,
    p_bill_ids: input.billIds,
    p_amount: input.amount,
    p_cash_account_id: input.cashAccountId,
    p_note: input.note?.trim() || undefined,
    p_allocations: input.allocations?.map((a) => ({ bill_id: a.billId, amount: a.amount })),
  });
  if (error) throw error;
  return data as unknown as ReceiptRow;
}

export async function requestBillWaiver(billId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('waive_bill', { p_bill_id: billId, p_reason: reason });
  if (error) throw error;
}

export async function decideBillWaiver(
  billId: string,
  approve: boolean,
  note?: string,
): Promise<void> {
  const { error } = await supabase.rpc(approve ? 'approve_waiver' : 'reject_waiver', {
    p_bill_id: billId,
    p_note: note?.trim() || undefined,
  });
  if (error) throw error;
}

export async function cancelBill(billId: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_bill', { p_bill_id: billId, p_reason: reason });
  if (error) throw error;
}

/** 'voided' when the receipt is void now, 'pending_approval' when the approval matrix asks for approval first. */
export async function voidReceipt(receiptId: string, reason: string): Promise<'voided' | 'pending_approval'> {
  const { data, error } = await supabase.rpc('void_receipt', {
    p_receipt_id: receiptId,
    p_reason: reason,
  });
  if (error) throw error;
  return data === 'pending_approval' ? 'pending_approval' : 'voided';
}

/** True when at least one IPL bill (not cancelled) exists for the month, e.g. '2026-12-01'. */
export async function hasIplBillsForPeriod(period: string): Promise<boolean> {
  const { count, error } = await supabase
    .from('bills')
    .select('id', { count: 'exact', head: true })
    .eq('bill_type', 'ipl')
    .eq('period', period)
    .neq('status', 'cancelled');
  if (error) throw error;
  return (count ?? 0) > 0;
}

export async function listBillingRates(): Promise<BillingRateRow[]> {
  const { data, error } = await supabase
    .from('billing_rates')
    .select('*')
    .order('effective_from', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export async function listBillingComponents(): Promise<BillingComponentRow[]> {
  const { data, error } = await supabase
    .from('billing_components')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function upsertBillingComponent(input: {
  id?: string;
  name?: string;
  isActive?: boolean;
}): Promise<string> {
  const { data, error } = await supabase.rpc('upsert_billing_component', {
    // The generated type has no null for a required argument; PostgREST passes null to the RPC.
    p_id: (input.id ?? null) as string,
    // Null name / null is_active keep the stored values on update (a new component defaults to active).
    p_name: (input.name ?? null) as string,
    p_is_active: (input.isActive ?? null) as boolean,
  });
  if (error) throw error;
  return data;
}

export async function setBillingRates(input: {
  effectiveFrom: string;
  items: Array<{ componentId: string; amount: number }>;
  note?: string;
}): Promise<number> {
  const { data, error } = await supabase.rpc('set_billing_rates', {
    p_effective_from: input.effectiveFrom,
    p_items: input.items.map((item) => ({ component_id: item.componentId, amount: item.amount })),
    p_note: input.note?.trim() || undefined,
  });
  if (error) throw error;
  return data;
}

export interface ExemptionListItem extends ExemptionRow {
  unit_label: string;
}

export async function listExemptions(): Promise<ExemptionListItem[]> {
  const { data, error } = await supabase
    .from('unit_component_exemptions')
    .select('*, units!inner(label)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(({ units, ...row }) => ({ ...row, unit_label: units.label }));
}

export async function addExemption(input: {
  unitId: string;
  componentIds: string[];
  validFrom: string;
  validUntil?: string | null;
  reason: string;
}): Promise<string[]> {
  const { data, error } = await supabase.rpc('add_unit_component_exemption', {
    p_unit_id: input.unitId,
    p_component_ids: input.componentIds,
    p_valid_from: input.validFrom,
    p_valid_until: (input.validUntil ?? null) as string,
    p_reason: input.reason.trim(),
  });
  if (error) throw error;
  return data;
}

export async function revokeExemption(id: string): Promise<void> {
  const { error } = await supabase.rpc('revoke_unit_component_exemption', { p_id: id });
  if (error) throw error;
}

export async function listBillItems(billIds: string[]): Promise<BillItemRow[]> {
  if (billIds.length === 0) return [];
  // Chunked so the URL stays short and one response (50 bills x up to 12 components) stays under
  // the API row limit.
  const chunks: string[][] = [];
  for (let i = 0; i < billIds.length; i += 50) chunks.push(billIds.slice(i, i + 50));
  const results = await Promise.all(
    chunks.map(async (chunk) => {
      const { data, error } = await supabase
        .from('bill_items')
        .select('*, billing_components(sort_order)')
        .in('bill_id', chunk);
      if (error) throw error;
      return data ?? [];
    }),
  );
  // Same order as the receipt: the component order set by the treasurer.
  return results
    .flat()
    .sort(
      (a, b) =>
        (a.billing_components?.sort_order ?? 0) - (b.billing_components?.sort_order ?? 0) ||
        a.created_at.localeCompare(b.created_at),
    )
    .map(({ billing_components: _order, ...item }) => item);
}

export interface ComponentReportRow {
  period: string;
  component_id: string | null;
  component_name: string | null;
  billed: number;
  paid: number;
  outstanding: number;
  waived: number;
}

export async function getComponentReport(from: string, to: string): Promise<ComponentReportRow[]> {
  const { data, error } = await supabase.rpc('get_component_report', {
    p_from: from,
    p_to: to,
  });
  if (error) throw error;
  return (data ?? []) as unknown as ComponentReportRow[];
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

export interface AdminBillFilters {
  status?: BillStatus | 'all';
  period?: string;
  search?: string;
}

/** One page of bills, newest period first; the house search runs on the server. */
export async function listAdminBillsPage(
  filters: AdminBillFilters,
  page: number,
  pageSize: number,
): Promise<Paged<AdminBillItem>> {
  const { from, to } = pageRange(page, pageSize);
  let query = supabase
    .from('bills')
    .select('*, units!inner(label), rts!inner(number)', { count: 'exact' })
    .order('period', { ascending: false, nullsFirst: false })
    .order('due_date', { ascending: false })
    .order('id', { ascending: false })
    .range(from, to);

  if (filters.status && filters.status !== 'all') {
    query = query.eq('status', filters.status);
  }
  if (filters.period) {
    query = query.eq('period', filters.period);
  }
  const pattern = likePattern(filters.search ?? '');
  if (pattern) {
    query = query.ilike('units.label', pattern);
  }

  const { data, error, count } = await query;
  if (error) {
    if (isRangeNotSatisfiable(error)) return { rows: [], total: 0 };
    throw error;
  }

  type JoinedBill = BillRow & { units?: { label: string } | null; rts?: { number: number } | null };
  const rows = ((data ?? []) as unknown as JoinedBill[]).map((row) => ({
    ...row,
    unit_label: row.units?.label ?? '',
    rt_number: row.rts?.number ?? 0,
  }));
  return { rows, total: count ?? 0 };
}

export interface BillSummary {
  total: number;
  paid: number;
  unpaid_amount: number;
  pending: number;
}

/** Card figures over every bill that matches the status and month filters (not just the page on screen). */
export async function getBillSummary(filters: Pick<AdminBillFilters, 'status' | 'period'>): Promise<BillSummary> {
  const { data, error } = await supabase.rpc('get_bill_summary', {
    p_period: filters.period,
    p_status: filters.status && filters.status !== 'all' ? filters.status : undefined,
  });
  if (error) throw error;
  return data as unknown as BillSummary;
}

/** Bills of a house that can still take a payment: what is owed on each, for the treasurer's month picker. */
export interface OpenBillOption {
  id: string;
  description: string | null;
  period: string | null;
  amount: number;
  paid_amount: number;
  status: BillStatus;
}

export async function listOpenBillsForUnit(unitId: string): Promise<OpenBillOption[]> {
  const { data, error } = await supabase
    .from('bills')
    .select('id, description, period, amount, paid_amount, status')
    .eq('unit_id', unitId)
    .in('status', ['unpaid', 'pending_verification'])
    .order('period', { ascending: true, nullsFirst: false });
  if (error) throw error;
  return (data ?? []) as OpenBillOption[];
}

export interface InstallmentOverviewRow {
  bill_id: string;
  unit_id: string;
  unit_label: string;
  rt_number: number;
  period: string | null;
  amount: number;
  paid_amount: number;
  remaining: number;
  status: BillStatus;
  installments_paid: number;
  plan_mode: 'flexible' | 'fixed' | null;
  plan_count: number | null;
  parts_left: number | null;
}

export interface InstallmentOverview {
  rows: InstallmentOverviewRow[];
  total_remaining: number;
  total_bills: number;
}

export async function listInstallmentOverview(input: {
  period?: string;
  cursor?: string;
  limit?: number;
}): Promise<InstallmentOverview> {
  const { data, error } = await supabase.rpc('list_installment_overview', {
    p_period: input.period || undefined,
    p_cursor: input.cursor || undefined,
    p_limit: input.limit ?? 50,
  });
  if (error) throw error;
  return data as unknown as InstallmentOverview;
}
