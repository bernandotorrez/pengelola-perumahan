import { z } from '@/lib/zod';
import {
  listAuditLogs,
  listSecurityAlerts,
  type AuditEntry,
  type SecurityAlert,
} from '@/features/audit/api';
import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export const ACTIVITY_SHOW = 6;
export const ALERT_WINDOW_DAYS = 7;
export const ALERT_SHOW = 3;
/** Newest rows read to find each job's latest run; plenty for the ~15 scheduled jobs. */
const JOB_RUN_WINDOW = 300;

export async function getRecentActivity(): Promise<AuditEntry[]> {
  const page = await listAuditLogs(
    { actorId: '', table: '', action: '', fromDate: '', toDate: '' },
    null,
    ACTIVITY_SHOW,
  );
  return page.rows;
}

export async function getRecentSecurityAlerts(): Promise<SecurityAlert[]> {
  return listSecurityAlerts(ALERT_WINDOW_DAYS);
}

/* ---- scheduled job health ------------------------------------------------------------------ */

const jobRunSchema = z.object({
  job_name: z.string(),
  status: z.enum(['running', 'success', 'failed']),
  started_at: z.string(),
  error: z.string().nullable(),
});
type JobRunRow = z.infer<typeof jobRunSchema>;

export interface JobHealthItem {
  name: string;
  status: JobRunRow['status'];
  startedAt: string;
}

export interface JobHealth {
  jobs: JobHealthItem[];
  failed: number;
}

/** Latest run per job; failed jobs first so a problem is never below the fold. */
export function summarizeJobRuns(rows: readonly JobRunRow[]): JobHealth {
  const latest = new Map<string, JobRunRow>();
  for (const row of rows) {
    const known = latest.get(row.job_name);
    if (!known || row.started_at > known.started_at) latest.set(row.job_name, row);
  }
  const jobs = [...latest.values()]
    .map((row) => ({ name: row.job_name, status: row.status, startedAt: row.started_at }))
    .sort((a, b) => {
      const rank = (item: JobHealthItem) =>
        item.status === 'failed' ? 0 : item.status === 'running' ? 1 : 2;
      return rank(a) - rank(b) || a.name.localeCompare(b.name);
    });
  return { jobs, failed: jobs.filter((job) => job.status === 'failed').length };
}

export async function getJobHealth(estateId: string): Promise<JobHealth> {
  const { data, error } = await supabase
    .from('job_runs')
    .select('job_name,status,started_at,error')
    .eq('estate_id', estateId)
    .order('started_at', { ascending: false })
    .limit(JOB_RUN_WINDOW);
  if (error) throw toAppError(error);
  return summarizeJobRuns(z.array(jobRunSchema).parse(data ?? []));
}

/* ---- accounts ------------------------------------------------------------------------------ */

export interface AccountSummary {
  staffAccounts: number;
  customRoles: number;
}

/** Distinct people holding at least one active board or security role. */
export function countStaffAccounts(rows: readonly { user_id: string; role: string }[]): number {
  return new Set(rows.filter((row) => row.role !== 'warga').map((row) => row.user_id)).size;
}

export async function getAccountSummary(estateId: string): Promise<AccountSummary> {
  const [roles, custom] = await Promise.all([
    supabase
      .from('user_roles')
      .select('user_id,role')
      .eq('estate_id', estateId)
      .is('revoked_at', null)
      .limit(2000),
    supabase
      .from('estate_roles')
      .select('id', { head: true, count: 'exact' })
      .eq('estate_id', estateId),
  ]);
  if (roles.error) throw toAppError(roles.error);
  if (custom.error) throw toAppError(custom.error);
  return { staffAccounts: countStaffAccounts(roles.data ?? []), customRoles: custom.count ?? 0 };
}
