import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { MAX_ATTEMPTS, runProofCheck, type Completion, type ProofCheckJob } from '../_shared/proofCheck.ts';

// Called every minute by pg_cron/pg_net (private.request_proof_check_dispatch) with the internal secret.
// Claims a few due payment proof checks, reads each proof with the AI and stores the outcome. The verdict only
// labels the payment for the treasurer; this function never approves or rejects a payment.
Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const expectedSecret = Deno.env.get('INTERNAL_FUNCTION_SECRET');
  const suppliedSecret = req.headers.get('x-internal-secret');
  if (!expectedSecret || suppliedSecret !== expectedSecret) {
    return jsonResponse({ error: 'common.forbidden' }, 403);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'server.misconfigured' }, 500);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: claimed, error: claimError } = await admin.rpc('claim_proof_checks', { p_limit: 5 });
  if (claimError) {
    await logWorkerFailure(admin, `claim_failed:${claimError.code ?? 'unknown'}`);
    return jsonResponse({ error: 'claim_failed' }, 500);
  }

  const jobs = (claimed ?? []) as ProofCheckJob[];
  const deps = {
    fetch,
    createSignedUrl: async (path: string, expiresInSeconds: number) => {
      const { data, error } = await admin.storage.from('payment-proofs').createSignedUrl(path, expiresInSeconds);
      if (error || !data?.signedUrl) throw new Error('signed_url_failed');
      return data.signedUrl;
    },
  };

  // All claimed jobs run at once so a batch takes as long as its slowest call, well inside the time that
  // a claim stays valid (5 minutes) and the function limits.
  const failures = await Promise.all(jobs.map((job) => processJob(admin, job, deps)));
  const firstFailure = failures.find((f): f is string => f !== null);
  if (firstFailure) await logWorkerFailure(admin, firstFailure);
  return jsonResponse({ processed: failures.filter((f) => f === null).length });
});

// Worker problems (a broken claim or complete call) must show up in the job log. Only an error code is
// stored: never the request, which carries the API key and a signed link. Repeats are logged once per 30 minutes.
async function logWorkerFailure(admin: ReturnType<typeof createClient>, error: string): Promise<void> {
  try {
    const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const { count } = await admin
      .from('job_runs')
      .select('id', { count: 'exact', head: true })
      .eq('job_name', 'proof_check_worker')
      .eq('status', 'failed')
      .eq('error', error)
      .gte('started_at', since);
    if (!count) {
      await admin
        .from('job_runs')
        .insert({ job_name: 'proof_check_worker', status: 'failed', error, finished_at: new Date().toISOString() });
    }
  } catch {
    // Logging is best effort.
  }
}

async function processJob(
  admin: ReturnType<typeof createClient>,
  job: ProofCheckJob,
  deps: Parameters<typeof runProofCheck>[1],
): Promise<string | null> {
  let completion: Completion;
  try {
    completion = await runProofCheck(job, deps);
  } catch {
    // Never log the request: it carries the API key and a signed link.
    completion =
      job.attempts < MAX_ATTEMPTS
        ? { status: 'retry', result: null, reason: 'Galat tak terduga', usage: null, retryInMinutes: 2 ** job.attempts }
        : { status: 'failed', result: null, reason: 'Galat tak terduga (percobaan habis)', usage: null };
  }

  const { error } = await admin.rpc('complete_proof_check', {
    p_id: job.check_id,
    p_status: completion.status,
    p_result: completion.result,
    p_reason: completion.reason,
    p_usage: completion.usage,
    p_retry_in_minutes: completion.retryInMinutes ?? null,
  });
  return error ? `complete_failed:${error.code ?? 'unknown'}` : null;
}
