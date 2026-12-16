import { supabase } from '@/lib/supabase';

export interface AiCheckSettings {
  enabled: boolean;
  model: string;
  key_hint: string | null;
  has_key: boolean;
}

/** Settings for the estate. The API key is never returned, only whether one is stored and its last characters. */
export async function getAiCheckSettings(): Promise<AiCheckSettings> {
  const { data, error } = await supabase.rpc('get_ai_check_settings');
  if (error) throw error;
  return data as unknown as AiCheckSettings;
}

/** `apiKey` undefined keeps the stored key, an empty string removes it, anything else replaces it. */
export async function setAiCheckSettings(input: {
  enabled: boolean;
  model: string;
  apiKey?: string;
}): Promise<void> {
  const { error } = await supabase.rpc('set_ai_check_settings', {
    p_enabled: input.enabled,
    p_model: input.model,
    // The generated type has no null for an optional argument; PostgREST passes null to the RPC.
    p_api_key: (input.apiKey ?? null) as string,
  });
  if (error) throw error;
}

const PROOF_CHECK_POLL_MS = 15_000;

/** How often the queue should refresh: only while some visible payment still waits for the AI. */
export function proofCheckPollMs(
  items: ReadonlyArray<{ ai_check: { status: string } | null }> | undefined,
): number | false {
  const waiting = items?.some((i) => i.ai_check?.status === 'queued' || i.ai_check?.status === 'running');
  return waiting ? PROOF_CHECK_POLL_MS : false;
}

export async function requestProofRecheck(paymentId: string): Promise<void> {
  const { error } = await supabase.rpc('request_proof_recheck', { p_payment_id: paymentId });
  if (error) throw error;
}
