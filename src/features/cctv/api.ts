import type { Tables, TablesInsert } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

type Camera = Tables<'cctv_cameras'>;

export type DirectoryCamera = Pick<
  Camera,
  'id' | 'name' | 'location_text' | 'visibility' | 'channel_no' | 'app_link' | 'web_link'
> & { block_code: string | null };

export type ManagedCamera = Pick<
  Camera,
  | 'id'
  | 'name'
  | 'location_text'
  | 'block_id'
  | 'visibility'
  | 'device_serial'
  | 'channel_no'
  | 'app_link'
  | 'web_link'
  | 'sort_order'
  | 'is_active'
>;

export type CameraDraft = Omit<ManagedCamera, 'id'>;
export type CameraBlock = Pick<Tables<'blocks'>, 'id' | 'code' | 'name'>;

export async function listCameras(): Promise<DirectoryCamera[]> {
  const { data, error } = await supabase.rpc('list_cameras');
  if (error) throw error;
  return data ?? [];
}

export async function listManagedCameras(): Promise<ManagedCamera[]> {
  const { data, error } = await supabase.rpc('list_cameras_for_admin');
  if (error) throw error;
  return data ?? [];
}

export async function listCameraBlocks(estateId: string): Promise<CameraBlock[]> {
  const { data, error } = await supabase
    .from('blocks')
    .select('id, code, name')
    .eq('estate_id', estateId)
    .order('sort_order')
    .order('code');
  if (error) throw error;
  return data ?? [];
}

export async function saveCamera(estateId: string, id: string | null, draft: CameraDraft) {
  const row: TablesInsert<'cctv_cameras'> = { ...draft, estate_id: estateId };
  const request = id
    ? supabase.from('cctv_cameras').update(draft).eq('estate_id', estateId).eq('id', id)
    : supabase.from('cctv_cameras').insert(row);
  const { error } = await request.select('id').single();
  if (error) throw error;
}

export async function deleteCamera(estateId: string, id: string) {
  const { error } = await supabase
    .from('cctv_cameras')
    .delete()
    .eq('estate_id', estateId)
    .eq('id', id)
    .select('id')
    .single();
  if (error) throw error;
}
