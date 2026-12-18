import { z } from '@/lib/zod';
import { AppError, toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

const entrySchema = z.object({
  action: z.enum(['check_in', 'check_out']),
  pass_id: z.uuid().optional(),
  log_id: z.uuid().nullable(),
  visitor_name: z.string(),
  unit_label: z.string(),
  host_name: z.string().nullable(),
  purpose: z.string().nullable(),
  watchlist_warning: z.string().nullable(),
});

async function manualEntry(code: string, passId?: string) {
  const { data, error } = await supabase.rpc('visitor_manual_entry', {
    p_code: code,
    p_confirm_pass_id: passId,
  });
  if (error) throw toAppError(error);
  const failure = z.object({ error: z.enum(['invalid_code', 'pass_unavailable', 'rate_limited']) }).safeParse(data);
  if (failure.success) throw new AppError('MANUAL_ENTRY', 'visitor_gate.' + failure.data.error);
  return entrySchema.parse(data);
}

export async function previewVisitorEntry(token: string) {
  if (token.length === 6) return manualEntry(token);
  const { data, error } = await supabase.rpc('preview_visitor_entry', { p_token: token });
  if (error) throw toAppError(error);
  return entrySchema.parse(data);
}

export async function checkInVisitor(token: string, passId?: string) {
  if (token.length === 6) {
    if (!passId) throw new AppError('MANUAL_ENTRY', 'visitor_gate.invalid_code');
    await manualEntry(token, passId);
    return;
  }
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
