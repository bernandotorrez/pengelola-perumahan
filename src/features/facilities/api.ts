import { withAssetPhotos } from '@/features/assets/api';
import type { Tables } from '@/lib/database.types';
import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export type Facility = Tables<'facilities'>;
export type FacilityDraft = Pick<
  Facility,
  'name' | 'type' | 'block_id' | 'location_text' | 'condition' | 'notes' | 'is_active' | 'photo_paths'
>;

export async function listFacilities(estateId: string) {
  const { data, error } = await supabase
    .from('facilities')
    .select('*')
    .eq('estate_id', estateId)
    .order('name');
  if (error) throw toAppError(error);
  return data;
}

export async function listFacilityBlocks(estateId: string) {
  const { data, error } = await supabase
    .from('blocks')
    .select('id, code')
    .eq('estate_id', estateId)
    .order('code');
  if (error) throw toAppError(error);
  return data;
}

/** Uploads new photos first and removes the ones the user dropped only after the row is saved. */
export async function saveFacility(
  estateId: string,
  facility: Facility | null,
  draft: FacilityDraft,
  files: File[],
) {
  const id = facility?.id ?? crypto.randomUUID();
  const previous = facility?.photo_paths ?? [];

  await withAssetPhotos(`${estateId}/facilities/${id}`, files, async (uploaded) => {
    const photo_paths = [...draft.photo_paths, ...uploaded];
    const request = facility
      ? supabase.from('facilities').update({ ...draft, photo_paths }).eq('estate_id', estateId).eq('id', id)
      : supabase.from('facilities').insert({ ...draft, id, estate_id: estateId, photo_paths });
    const { error } = await request.select('id').single();
    if (error) throw toAppError(error);

    const removed = previous.filter((path) => !photo_paths.includes(path));
    if (removed.length) await supabase.storage.from('media').remove(removed);
  });
}
