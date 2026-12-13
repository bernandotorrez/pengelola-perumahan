import { describe, expect, it } from 'vitest';
import { countStaffAccounts, summarizeJobRuns } from './adminSystemApi';

const run = (job_name: string, status: 'running' | 'success' | 'failed', started_at: string) => ({
  job_name,
  status,
  started_at,
  error: null,
});

describe('summarizeJobRuns', () => {
  it('keeps only the latest run of each job and counts the ones that failed last', () => {
    const health = summarizeJobRuns([
      run('billing_reminders', 'failed', '2026-12-10T01:00:00Z'),
      run('billing_reminders', 'success', '2026-12-12T01:00:00Z'),
      run('security_alerts', 'failed', '2026-12-12T02:00:00Z'),
      run('security_alerts', 'success', '2026-12-11T02:00:00Z'),
    ]);
    expect(health.jobs).toHaveLength(2);
    expect(health.failed).toBe(1);
    expect(health.jobs.find((job) => job.name === 'billing_reminders')?.status).toBe('success');
  });

  it('lists failed jobs first, then running, then healthy ones alphabetically', () => {
    const health = summarizeJobRuns([
      run('a_job', 'success', '2026-12-12T01:00:00Z'),
      run('b_job', 'running', '2026-12-12T01:00:00Z'),
      run('c_job', 'failed', '2026-12-12T01:00:00Z'),
      run('0_job', 'success', '2026-12-12T01:00:00Z'),
    ]);
    expect(health.jobs.map((job) => job.name)).toEqual(['c_job', 'b_job', '0_job', 'a_job']);
  });

  it('handles no runs at all', () => {
    expect(summarizeJobRuns([])).toEqual({ jobs: [], failed: 0 });
  });
});

describe('countStaffAccounts', () => {
  it('counts each person once and ignores plain residents', () => {
    expect(
      countStaffAccounts([
        { user_id: 'u1', role: 'bendahara' },
        { user_id: 'u1', role: 'sekretaris' },
        { user_id: 'u2', role: 'security' },
        { user_id: 'u3', role: 'warga' },
      ]),
    ).toBe(2);
  });
});
