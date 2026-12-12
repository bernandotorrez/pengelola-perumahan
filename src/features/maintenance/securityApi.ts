import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { TicketRow } from './api';

const TICKET_SELECT = '*, facilities(name), vendors(name)';

/**
 * Tickets the signed-in guard opened. RLS already limits a guard to their own tickets
 * (tickets_read); the explicit filter also keeps a coordinator's list to their own reports.
 */
export async function listMyTickets(estateId: string, userId: string): Promise<TicketRow[]> {
  const { data, error } = await supabase
    .from('maintenance_tickets')
    .select(TICKET_SELECT)
    .eq('estate_id', estateId)
    .eq('created_by', userId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw toAppError(error);
  return data;
}

/** Status timeline of several tickets at once, oldest first. */
export async function listTicketTimelines(estateId: string, ticketIds: string[]) {
  if (ticketIds.length === 0) return [];
  const { data, error } = await supabase
    .from('ticket_events')
    .select('id, ticket_id, from_status, to_status, note, created_at')
    .eq('estate_id', estateId)
    .in('ticket_id', ticketIds)
    .order('created_at')
    .order('id');
  if (error) throw toAppError(error);
  return data;
}
