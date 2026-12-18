import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';
import { ResidentRegistrationError, toFunctionError, toRegistrationError } from './errors';

export type Occupancy = Database['public']['Enums']['household_occupancy'];

export interface RegisterResidentInput {
  unitId: string;
  email: string;
  fullName: string;
  /** Normalised to the 62… form. */
  phone: string;
  occupancy: Occupancy;
}

/** A freshly issued link token. It is shown once and must never be put in a query cache or storage. */
export interface IssuedActivation {
  userId: string;
  token: string;
  expiresAt: string;
}

export interface PendingActivation {
  userId: string;
  fullName: string;
  phone: string | null;
  unitLabel: string;
  expiresAt: string;
  expired: boolean;
}

function readIssued(value: unknown, fallbackUserId?: string): IssuedActivation {
  const body = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const userId = typeof body.user_id === 'string' ? body.user_id : fallbackUserId;
  if (typeof body.token !== 'string' || typeof body.expires_at !== 'string' || !userId) {
    throw new ResidentRegistrationError('resident.register_failed');
  }
  return { userId, token: body.token, expiresAt: body.expires_at };
}

export async function registerResident(input: RegisterResidentInput): Promise<IssuedActivation> {
  const { data, error } = await supabase.functions.invoke('register-resident', {
    body: {
      unit_id: input.unitId,
      email: input.email.trim(),
      full_name: input.fullName.trim(),
      phone: input.phone,
      occupancy: input.occupancy,
    },
  });
  if (error) throw await toFunctionError(error);
  return readIssued(data);
}

/** Replaces the open link of an account that has not been activated yet. */
export async function reissueActivation(userId: string): Promise<IssuedActivation> {
  const { data, error } = await supabase.rpc('reissue_resident_activation', { p_user_id: userId });
  if (error) throw toRegistrationError(error);
  return readIssued(data, userId);
}

export async function listPendingActivations(): Promise<PendingActivation[]> {
  const { data, error } = await supabase.rpc('list_pending_resident_activations');
  if (error) throw toRegistrationError(error);
  return (data ?? []).map((row) => ({
    userId: row.user_id,
    fullName: row.full_name,
    phone: row.phone,
    unitLabel: row.unit_label,
    expiresAt: row.expires_at,
    expired: row.expired,
  }));
}

/** Public: does the link still work? Never consumes it. */
export async function checkActivationToken(token: string): Promise<boolean> {
  const { data, error } = await supabase.functions.invoke('resident-activate', {
    body: { action: 'check', token },
  });
  if (error) throw await toFunctionError(error);
  return typeof data === 'object' && data !== null && 'valid' in data && data.valid === true;
}

/** Public: sets the password from a link and returns the email to sign in with. */
export async function activateAccount(input: {
  token: string;
  password: string;
  consentVersion: string;
}): Promise<string> {
  const { data, error } = await supabase.functions.invoke('resident-activate', {
    body: {
      action: 'activate',
      token: input.token,
      password: input.password,
      consent_version: input.consentVersion,
    },
  });
  if (error) throw await toFunctionError(error);
  if (typeof data !== 'object' || data === null || !('email' in data) || typeof data.email !== 'string') {
    throw new ResidentRegistrationError('resident.activate_failed');
  }
  return data.email;
}
