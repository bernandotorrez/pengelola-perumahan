import { withAssetPhotos } from '@/features/assets/api';
import type { Enums, Tables } from '@/lib/database.types';
import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export type Ticket = Tables<'maintenance_tickets'>;
export type TicketRow = Ticket & {
  facilities: { name: string } | null;
  vendors: { name: string } | null;
};
export type Schedule = Tables<'maintenance_schedules'>;
export type TicketStatus = Enums<'ticket_status'>;
export type TicketPriority = Enums<'ticket_priority'>;

export interface TicketInput {
  title: string;
  description: string;
  priority: TicketPriority;
  facility_id: string | null;
  assignee_id: string | null;
  vendor_id: string | null;
  cost_estimate: number | null;
  scheduled_at: string | null;
}

// PostgREST accepts null for any argument, but the generated types only make defaulted ones optional.
const nullable = <T>(value: T | null) => value as T;

const TICKET_SELECT = '*, facilities(name), vendors(name)';

export async function listTickets(estateId: string): Promise<TicketRow[]> {
  const { data, error } = await supabase
    .from('maintenance_tickets')
    .select(TICKET_SELECT)
    .eq('estate_id', estateId)
    .order('created_at', { ascending: false })
    .limit(300);
  if (error) throw toAppError(error);
  return data;
}

export async function getTicket(estateId: string, id: string): Promise<TicketRow | null> {
  const { data, error } = await supabase
    .from('maintenance_tickets')
    .select(TICKET_SELECT)
    .eq('estate_id', estateId)
    .eq('id', id)
    .maybeSingle();
  if (error) throw toAppError(error);
  return data;
}

export async function listTicketEvents(estateId: string, ticketId: string) {
  const { data, error } = await supabase
    .from('ticket_events')
    .select('id, from_status, to_status, note, actor_id, created_at')
    .eq('estate_id', estateId)
    .eq('ticket_id', ticketId)
    .order('created_at')
    .order('id');
  if (error) throw toAppError(error);
  return data;
}

export async function listAssignees() {
  const { data, error } = await supabase.rpc('list_maintenance_assignees');
  if (error) throw toAppError(error);
  return data;
}

export async function createTicket(estateId: string, input: TicketInput, files: File[]) {
  const id = crypto.randomUUID();
  return withAssetPhotos(`${estateId}/tickets/${id}`, files, async (paths) => {
    const { data, error } = await supabase.rpc('create_maintenance_ticket', {
      p_id: id,
      p_title: input.title,
      p_description: input.description,
      p_facility_id: nullable(input.facility_id),
      p_priority: input.priority,
      p_assignee_id: input.assignee_id ?? undefined,
      p_vendor_id: input.vendor_id ?? undefined,
      p_cost_estimate: input.cost_estimate ?? undefined,
      p_before_photo_paths: paths,
    });
    if (error) throw toAppError(error);
    return data;
  });
}

export async function updateTicket(
  estateId: string,
  ticket: Ticket,
  input: TicketInput,
  keptPhotos: string[],
  files: File[],
) {
  await withAssetPhotos(`${estateId}/tickets/${ticket.id}`, files, async (paths) => {
    const { error } = await supabase.rpc('update_maintenance_ticket', {
      p_ticket_id: ticket.id,
      p_title: input.title,
      p_description: input.description,
      p_priority: input.priority,
      p_facility_id: nullable(input.facility_id),
      p_assignee_id: nullable(input.assignee_id),
      p_vendor_id: nullable(input.vendor_id),
      p_cost_estimate: nullable(input.cost_estimate),
      p_scheduled_at: nullable(input.scheduled_at),
      p_before_photo_paths: [...keptPhotos, ...paths],
    });
    if (error) throw toAppError(error);
  });
}

export async function changeTicketStatus(
  estateId: string,
  ticket: Ticket,
  change: {
    status: TicketStatus;
    note: string;
    actualCost?: number | null;
    scheduledAt?: string | null;
    afterFiles?: File[];
  },
) {
  await withAssetPhotos(`${estateId}/tickets/${ticket.id}`, change.afterFiles ?? [], async (paths) => {
    const { error } = await supabase.rpc('update_ticket_status', {
      p_ticket_id: ticket.id,
      p_status: change.status,
      p_note: change.note,
      p_actual_cost: change.actualCost ?? undefined,
      p_scheduled_at: change.scheduledAt ?? undefined,
      p_after_photo_paths: change.status === 'done' ? [...ticket.after_photo_paths, ...paths] : undefined,
    });
    if (error) throw toAppError(error);
  });
}

export async function convertReportToTicket(
  reportId: string,
  priority: TicketPriority,
  facilityId: string | null,
) {
  const { data, error } = await supabase.rpc('convert_report_to_ticket', {
    p_report_id: reportId,
    p_priority: priority,
    p_facility_id: facilityId ?? undefined,
  });
  if (error) throw toAppError(error);
  return data;
}

export async function getReportTicket(reportId: string) {
  const { data, error } = await supabase.rpc('get_report_ticket', { p_report_id: reportId });
  if (error) throw toAppError(error);
  return data.at(0) ?? null;
}

export async function getTicketReport(ticketId: string) {
  const { data, error } = await supabase.rpc('get_ticket_report', { p_ticket_id: ticketId });
  if (error) throw toAppError(error);
  return data.at(0) ?? null;
}

export async function listTicketExpenses(estateId: string, ticketId: string) {
  const { data, error } = await supabase
    .from('cash_transactions')
    .select('id, amount, status, trx_date')
    .eq('estate_id', estateId)
    .eq('maintenance_ticket_id', ticketId)
    .eq('direction', 'out')
    .order('created_at', { ascending: false });
  if (error) throw toAppError(error);
  return data;
}

export async function recordTicketExpense(ticketId: string, accountId: string, categoryId: string) {
  const { data, error } = await supabase.rpc('record_ticket_expense', {
    p_ticket_id: ticketId,
    p_cash_account_id: accountId,
    p_category_id: categoryId,
  });
  if (error) throw toAppError(error);
  return data;
}

export async function listSchedules(estateId: string) {
  const { data, error } = await supabase
    .from('maintenance_schedules')
    .select('*, facilities(name), vendors(name)')
    .eq('estate_id', estateId)
    .order('next_due_date');
  if (error) throw toAppError(error);
  return data;
}

export type ScheduleDraft = Pick<
  Schedule,
  'title' | 'facility_id' | 'interval' | 'next_due_date' | 'lead_days' | 'vendor_id' | 'assignee_id' | 'is_active'
>;

export async function saveSchedule(estateId: string, schedule: Schedule | null, draft: ScheduleDraft) {
  const request = schedule
    ? supabase.from('maintenance_schedules').update(draft).eq('estate_id', estateId).eq('id', schedule.id)
    : supabase.from('maintenance_schedules').insert({ ...draft, id: crypto.randomUUID(), estate_id: estateId });
  const { error } = await request.select('id').single();
  if (error) throw toAppError(error);
}
