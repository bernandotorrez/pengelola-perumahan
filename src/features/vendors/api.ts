import type { Tables } from '@/lib/database.types';
import { toAppError } from '@/lib/errors';
import { isRangeNotSatisfiable, likePattern, pageRange, type Paged } from '@/lib/pagination';
import { supabase } from '@/lib/supabase';

export type Vendor = Tables<'vendors'>;
export type VendorDraft = Pick<
  Vendor,
  'name' | 'category' | 'contact_name' | 'phone' | 'email' | 'address' | 'status' | 'notes'
>;
export type VendorContract = Tables<'vendor_contracts'>;
export type ContractDraft = Pick<
  VendorContract,
  'title' | 'value' | 'start_date' | 'end_date' | 'status' | 'reminder_days' | 'document_id'
>;
/** The embedded document is null when it is archived or the caller may not read it (documents RLS). */
export type ContractRow = VendorContract & {
  documents: { title: string; file_path: string; file_name: string | null } | null;
};
export type BankAccount = Pick<
  Tables<'vendor_bank_accounts'>,
  'bank_name' | 'account_number' | 'account_holder'
>;

export async function listVendors(estateId: string) {
  const { data, error } = await supabase
    .from('vendors')
    .select('*')
    .eq('estate_id', estateId)
    .order('name');
  if (error) throw toAppError(error);
  return data;
}

export interface VendorFilters {
  search?: string;
  category?: string;
  status?: string;
}

/** One page of vendors by name; the name/contact search and the filters run on the server. */
export async function listVendorsPage(
  estateId: string,
  filters: VendorFilters,
  page: number,
  pageSize: number,
): Promise<Paged<Vendor>> {
  const { from, to } = pageRange(page, pageSize);
  let query = supabase
    .from('vendors')
    .select('*', { count: 'exact' })
    .eq('estate_id', estateId)
    .order('name')
    .order('id')
    .range(from, to);
  if (filters.category) query = query.eq('category', filters.category as Vendor['category']);
  if (filters.status) query = query.eq('status', filters.status as Vendor['status']);
  const pattern = likePattern(filters.search ?? '');
  if (pattern) query = query.or(`name.ilike.${pattern},contact_name.ilike.${pattern}`);
  const { data, error, count } = await query;
  if (error) {
    if (isRangeNotSatisfiable(error)) return { rows: [], total: 0 };
    throw toAppError(error);
  }
  return { rows: data ?? [], total: count ?? 0 };
}

export interface VendorCounts {
  total: number;
  active: number;
  inactive: number;
  blocked: number;
}

/** Card figures over every vendor of the estate (not the filtered page). */
export async function getVendorCounts(estateId: string): Promise<VendorCounts> {
  const head = () => supabase.from('vendors').select('id', { count: 'exact', head: true }).eq('estate_id', estateId);
  const [total, active, inactive, blocked] = await Promise.all([
    head(),
    head().eq('status', 'active'),
    head().eq('status', 'inactive'),
    head().eq('status', 'blocked'),
  ]);
  for (const result of [total, active, inactive, blocked]) {
    if (result.error) throw toAppError(result.error);
  }
  return {
    total: total.count ?? 0,
    active: active.count ?? 0,
    inactive: inactive.count ?? 0,
    blocked: blocked.count ?? 0,
  };
}

export async function getVendor(estateId: string, id: string) {
  const { data, error } = await supabase
    .from('vendors')
    .select('*')
    .eq('estate_id', estateId)
    .eq('id', id)
    .maybeSingle();
  if (error) throw toAppError(error);
  return data;
}

export async function saveVendor(estateId: string, vendor: Vendor | null, draft: VendorDraft) {
  const id = vendor?.id ?? crypto.randomUUID();
  const request = vendor
    ? supabase.from('vendors').update(draft).eq('estate_id', estateId).eq('id', id)
    : supabase.from('vendors').insert({ ...draft, id, estate_id: estateId });
  const { error } = await request.select('id').single();
  if (error) throw toAppError(error);
  return id;
}

/** Only the finance roles pass RLS; everybody else gets null and sees the masked label instead. */
export async function getVendorBank(estateId: string, vendorId: string): Promise<BankAccount | null> {
  const { data, error } = await supabase
    .from('vendor_bank_accounts')
    .select('bank_name, account_number, account_holder')
    .eq('estate_id', estateId)
    .eq('vendor_id', vendorId)
    .maybeSingle();
  if (error) throw toAppError(error);
  return data;
}

// The RPC reads three nulls as "remove the account", but the generated argument types only know strings.
const NULL_TEXT = null as unknown as string;

export async function setVendorBank(vendorId: string, bank: BankAccount | null) {
  const { error } = await supabase.rpc('set_vendor_bank_account', {
    p_vendor_id: vendorId,
    p_bank_name: bank ? bank.bank_name : NULL_TEXT,
    p_account_number: bank ? bank.account_number : NULL_TEXT,
    p_account_holder: bank ? bank.account_holder : NULL_TEXT,
  });
  if (error) throw toAppError(error);
}

export async function listContracts(estateId: string, vendorId: string): Promise<ContractRow[]> {
  const { data, error } = await supabase
    .from('vendor_contracts')
    .select('*, documents(title, file_path, file_name)')
    .eq('estate_id', estateId)
    .eq('vendor_id', vendorId)
    .order('start_date', { ascending: false });
  if (error) throw toAppError(error);
  return data;
}

export async function saveContract(
  estateId: string,
  vendorId: string,
  contract: VendorContract | null,
  draft: ContractDraft,
) {
  const request = contract
    ? supabase.from('vendor_contracts').update(draft).eq('estate_id', estateId).eq('id', contract.id)
    : supabase
        .from('vendor_contracts')
        .insert({ ...draft, id: crypto.randomUUID(), estate_id: estateId, vendor_id: vendorId });
  const { error } = await request.select('id').single();
  if (error) throw toAppError(error);
}

export async function getVendorOverview(vendorId: string) {
  const { data, error } = await supabase.rpc('get_vendor_overview', { p_vendor_id: vendorId });
  if (error) throw toAppError(error);
  return data.at(0) ?? null;
}

export async function listVendorTickets(estateId: string, vendorId: string) {
  const { data, error } = await supabase
    .from('maintenance_tickets')
    .select('id, title, status, completed_at, created_at, actual_cost, facilities(name)')
    .eq('estate_id', estateId)
    .eq('vendor_id', vendorId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw toAppError(error);
  return data;
}

export async function listVendorPayments(estateId: string, vendorId: string) {
  const { data, error } = await supabase
    .from('cash_transactions')
    .select('id, trx_date, amount, description, status, maintenance_ticket_id')
    .eq('estate_id', estateId)
    .eq('vendor_id', vendorId)
    .eq('direction', 'out')
    .order('trx_date', { ascending: false })
    .limit(100);
  if (error) throw toAppError(error);
  return data;
}

export async function listVendorRatings(estateId: string, vendorId: string) {
  const { data, error } = await supabase
    .from('vendor_ratings')
    .select('id, rating, comment, created_at, ticket_id, rated_by, maintenance_tickets(title)')
    .eq('estate_id', estateId)
    .eq('vendor_id', vendorId)
    .order('created_at', { ascending: false });
  if (error) throw toAppError(error);
  return data;
}

export async function rateVendor(vendorId: string, ticketId: string, rating: number, comment: string) {
  const { error } = await supabase.rpc('rate_vendor', {
    p_vendor_id: vendorId,
    p_ticket_id: ticketId,
    p_rating: rating,
    p_comment: comment,
  });
  if (error) throw toAppError(error);
}
