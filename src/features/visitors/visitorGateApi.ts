import { z } from '@/lib/zod';
import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

const entrySchema = z.object({
  action: z.enum(['check_in', 'check_out']),
  log_id: z.uuid().nullable(),
  visitor_name: z.string(),
  unit_label: z.string(),
  host_name: z.string().nullable(),
  purpose: z.string().nullable(),
  watchlist_warning: z.string().nullable(),
});

export async function previewVisitorEntry(token: string) {
  const { data, error } = await supabase.rpc('preview_visitor_entry', { p_token: token });
  if (error) throw toAppError(error);
  return entrySchema.parse(data);
}

export async function checkInVisitor(token: string) {
  const { error } = await supabase.rpc('visitor_check_in', { p_token: token });
  if (error) throw toAppError(error);
}

export async function checkOutVisitor(logId: string) {
  const { error } = await supabase.rpc('visitor_check_out', { p_log_id: logId });
  if (error) throw toAppError(error);
}

export async function listInsideVisitors() {
  const { data, error } = await supabase.rpc('list_inside_visitors');
  if (error) throw toAppError(error);
  return data;
}
