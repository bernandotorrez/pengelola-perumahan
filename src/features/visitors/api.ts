import { z } from '@/lib/zod';
import { AppError, toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Database } from '@/lib/database.types';

type VisitorPassTable = Database['public']['Tables']['visitor_passes'];
type CreateVisitorPass = Database['public']['Functions']['create_visitor_pass']['Args'];
type VisitorCursor = Pick<VisitorPassTable['Row'], 'id' | 'created_at'>;

const visitorListFields = 'id,visitor_name,visitor_type,status,valid_from,valid_until,created_at';

const createdPassSchema = z.object({
  pass_id: z.uuid(),
  token: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  url: z.string().regex(/^\/g\/[A-Za-z0-9_-]{22}$/),
});

const publicPassSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('active'),
    estate_name: z.string(),
    visitor_name: z.string(),
    block_code: z.string(),
    valid_from: z.iso.datetime({ offset: true }),
    valid_until: z.iso.datetime({ offset: true }),
  }),
  z.object({ status: z.enum(['used', 'expired', 'cancelled', 'not_found', 'rate_limited']) }),
]);

export async function listVisitorUnits(estateId: string, occupiedUnitIds: string[]) {
  if (occupiedUnitIds.length === 0) return [];
  const { data, error } = await supabase
    .from('units')
    .select('id,label')
    .eq('estate_id', estateId)
    .in('id', occupiedUnitIds)
    .order('label');

  if (error) throw toAppError(error);
  return data;
}

export async function listVisitorPasses(estateId: string, cursor: VisitorCursor | null) {
  const pageSize = 20;
  let query = supabase
    .from('visitor_passes')
    .select(visitorListFields)
    .eq('estate_id', estateId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(pageSize + 1);

  if (cursor) {
    query = query.or(`created_at.lt.${cursor.created_at},and(created_at.eq.${cursor.created_at},id.lt.${cursor.id})`);
  }

  const { data, error } = await query;
  if (error) throw toAppError(error);

  const items = data.slice(0, pageSize);
  const last = items.at(-1);
  return {
    items,
    nextCursor: data.length > pageSize && last ? { created_at: last.created_at, id: last.id } : undefined,
  };
}

export async function getVisitorPass(estateId: string, passId: string) {
  const { data, error } = await supabase
    .from('visitor_passes')
    .select(`${visitorListFields},host_id,unit_id,visitor_phone,vehicle_plate,purpose,is_multi_entry`)
    .eq('estate_id', estateId)
    .eq('id', passId)
    .single();

  if (error) throw toAppError(error);
  return data;
}

export async function createVisitorPass(input: CreateVisitorPass) {
  const { data, error } = await supabase.rpc('create_visitor_pass', input);
  if (error) throw toAppError(error);
  return createdPassSchema.parse(data);
}

export async function cancelVisitorPass(passId: string) {
  const { error } = await supabase.rpc('cancel_visitor_pass', { p_pass_id: passId });
  if (error) throw toAppError(error);
}

export async function getPublicVisitorPass(token: string, signal: AbortSignal) {
  if (!/^[A-Za-z0-9_-]{22}$/.test(token)) return { status: 'not_found' } as const;
  const base = import.meta.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321';
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';
  const url = new URL('/functions/v1/visitor-pass-public', base);
  url.searchParams.set('token', token);

  const response = await fetch(url, { headers: { apikey: key }, cache: 'no-store', signal });
  if (!response.ok && response.status !== 404 && response.status !== 429) {
    throw new AppError('VISITOR_PUBLIC_FAILED', 'errors.unknown');
  }
  return publicPassSchema.parse(await response.json());
}

export async function getMyVisitorCode(passId: string, replaceLegacy = false) {
  const { data, error } = await supabase.rpc('get_my_visitor_code', {
    p_pass_id: passId,
    p_replace_legacy: replaceLegacy,
  });
  if (error) throw toAppError(error);
  return createdPassSchema.shape.token.nullable().parse(data);
}

export async function getManualCode(passId: string) {
  const { data, error } = await supabase.rpc('get_my_visitor_manual_code', { p_pass_id: passId });
  if (error) throw toAppError(error);
  return z.string().regex(/^[0-9]{6}$/).parse(data);
}
