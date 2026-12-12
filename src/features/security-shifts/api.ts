import type { Database, Tables } from '@/lib/database.types';
import { AppError, toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

type Functions = Database['public']['Functions'];

export type SecurityPost = Tables<'security_posts'>;
export type ShiftTemplate = Tables<'shift_templates'>;
export type RosterShift = Functions['get_security_roster']['Returns'][number];
export type SecurityStaff = Functions['get_security_staff']['Returns'][number];
export type ShiftAssignment = Functions['save_security_shift']['Args'];
export type ScheduleCopy = Functions['copy_security_schedule']['Args'];

export async function readScheduleOptions(estateId: string, canSchedule: boolean) {
  const [estate, posts, templates, staff] = await Promise.all([
    supabase.from('estates').select('timezone').eq('id', estateId).single(),
    supabase.from('security_posts').select('*').eq('estate_id', estateId).order('name'),
    supabase.from('shift_templates').select('*').eq('estate_id', estateId).order('sort_order').order('name'),
    canSchedule ? supabase.rpc('get_security_staff') : Promise.resolve({ data: [], error: null }),
  ]);
  const error = estate.error ?? posts.error ?? templates.error ?? staff.error;
  if (error) throw toAppError(error);
  return {
    timezone: estate.data?.timezone ?? 'Asia/Jakarta',
    posts: posts.data ?? [],
    templates: templates.data ?? [],
    staff: staff.data ?? [],
  };
}

export async function readSecurityRoster(from: string, to: string) {
  const { data, error } = await supabase.rpc('get_security_roster', { p_from: from, p_to: to });
  if (error) throw toAppError(error);
  return data;
}

export async function saveSecurityShift(values: ShiftAssignment) {
  const { error } = await supabase.rpc('save_security_shift', values);
  if (error?.code === '23P01') throw new AppError(error.code, 'securitySchedule.overlap', error);
  if (error?.code === '22023') throw new AppError(error.code, 'securitySchedule.invalidAssignment', error);
  if (error) throw toAppError(error);
}

export async function cancelSecurityShift(shiftId: string) {
  const { error } = await supabase.rpc('cancel_security_shift', { p_shift_id: shiftId });
  if (error) throw toAppError(error);
}

export async function copySecuritySchedule(values: ScheduleCopy) {
  const { data, error } = await supabase.rpc('copy_security_schedule', values).single();
  if (error) throw toAppError(error);
  return data;
}

export async function saveSecurityPost(
  estateId: string,
  id: string | undefined,
  values: Pick<SecurityPost, 'name' | 'phone' | 'lat' | 'lng' | 'is_active'>,
) {
  const table = supabase.from('security_posts');
  const { data, error } = await (
    id ? table.update(values).eq('id', id).eq('estate_id', estateId) : table.insert({ ...values, estate_id: estateId })
  ).select('id').single();
  if (error) throw toAppError(error);
  return data.id;
}

export async function saveShiftTemplate(
  estateId: string,
  id: string | undefined,
  values: Pick<ShiftTemplate, 'name' | 'start_time' | 'end_time' | 'is_active' | 'sort_order'>,
) {
  const table = supabase.from('shift_templates');
  const { data, error } = await (
    id ? table.update(values).eq('id', id).eq('estate_id', estateId) : table.insert({ ...values, estate_id: estateId })
  ).select('id').single();
  if (error) throw toAppError(error);
  return data.id;
}
