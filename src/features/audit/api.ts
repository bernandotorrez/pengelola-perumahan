import { z } from '@/lib/zod';
import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export const AUDIT_PAGE_SIZE = 50;

const auditEntrySchema = z.object({
  id: z.number(),
  created_at: z.string(),
  actor_id: z.string().nullable(),
  actor_name: z.string().nullable(),
  action: z.string(),
  table_name: z.string().nullable(),
  record_id: z.string().nullable(),
  changed_fields: z.array(z.string()),
});
export type AuditEntry = z.infer<typeof auditEntrySchema>;

const filterOptionsSchema = z.object({
  actors: z.array(z.object({ id: z.string(), name: z.string() })),
  tables: z.array(z.string()),
  actions: z.array(z.string()),
});
export type AuditFilterOptions = z.infer<typeof filterOptionsSchema>;

export const ALERT_KINDS = [
  'reveal_burst',
  'reveal_failed',
  'void_burst',
  'self_approved_payment',
  'panic_cancel_burst',
  'bulk_export',
  'new_device',
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

const alertSchema = z.object({
  alert_key: z.string(),
  kind: z.enum(ALERT_KINDS),
  severity: z.enum(['high', 'medium', 'low']),
  alert_date: z.string(),
  actor_id: z.string().nullable(),
  actor_name: z.string().nullable(),
  event_count: z.number(),
  first_at: z.string(),
  last_at: z.string(),
});
export type SecurityAlert = z.infer<typeof alertSchema>;

export interface AuditFilters {
  actorId: string;
  table: string;
  action: string;
  /** Local date (yyyy-mm-dd), inclusive. */
  fromDate: string;
  /** Local date (yyyy-mm-dd), inclusive. */
  toDate: string;
}

export const EMPTY_AUDIT_FILTERS: AuditFilters = {
  actorId: '',
  table: '',
  action: '',
  fromDate: '',
  toDate: '',
};

export interface AuditCursor {
  createdAt: string;
  id: number;
}

export interface AuditPage {
  rows: AuditEntry[];
  nextCursor: AuditCursor | null;
}

const ESTATE_OFFSET = '+07:00';

/** Start of the given Asia/Jakarta calendar day, as an ISO instant. */
export function startOfLocalDay(date: string, addDays = 0): string {
  const base = new Date(`${date}T00:00:00${ESTATE_OFFSET}`);
  base.setUTCDate(base.getUTCDate() + addDays);
  return base.toISOString();
}

export async function listAuditLogs(
  filters: AuditFilters,
  cursor: AuditCursor | null,
  pageSize: number = AUDIT_PAGE_SIZE,
): Promise<AuditPage> {
  const { data, error } = await supabase.rpc('list_audit_logs', {
    p_actor_id: filters.actorId || undefined,
    p_table: filters.table || undefined,
    p_action: filters.action || undefined,
    p_from: filters.fromDate ? startOfLocalDay(filters.fromDate) : undefined,
    p_to: filters.toDate ? startOfLocalDay(filters.toDate, 1) : undefined,
    p_limit: pageSize + 1,
    p_before_created_at: cursor?.createdAt,
    p_before_id: cursor?.id,
  });
  if (error) throw toAppError(error);
  const all = z.array(auditEntrySchema).parse(data ?? []);
  const rows = all.slice(0, pageSize);
  const last = rows.at(-1);
  return {
    rows,
    nextCursor: all.length > pageSize && last ? { createdAt: last.created_at, id: last.id } : null,
  };
}

export async function getAuditFilterOptions(): Promise<AuditFilterOptions> {
  const { data, error } = await supabase.rpc('get_audit_filter_options');
  if (error) throw toAppError(error);
  return filterOptionsSchema.parse(data);
}

export async function listSecurityAlerts(days: number): Promise<SecurityAlert[]> {
  const { data, error } = await supabase.rpc('list_security_alerts', { p_days: days });
  if (error) throw toAppError(error);
  return z.array(alertSchema).parse(data ?? []);
}
