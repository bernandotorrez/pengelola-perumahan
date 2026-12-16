import type { Tables, TablesInsert } from '@/lib/database.types';
import { isRangeNotSatisfiable, pageRange, type Paged } from '@/lib/pagination';
import { supabase } from '@/lib/supabase';

export type Asset = Tables<'assets'>;
export type AssetDraft = Omit<TablesInsert<'assets'>, 'id' | 'estate_id' | 'created_at' | 'updated_at'>;

export async function listAssets(estateId: string, catalogue = true) {
  let query = supabase.from('assets').select('*').eq('estate_id', estateId).order('name');
  if (catalogue) query = query.eq('is_active', true);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

/** One page of every asset (admin view), by name. */
export async function listAssetsPage(estateId: string, page: number, pageSize: number): Promise<Paged<Asset>> {
  const { from, to } = pageRange(page, pageSize);
  const { data, error, count } = await supabase
    .from('assets')
    .select('*', { count: 'exact' })
    .eq('estate_id', estateId)
    .order('name')
    .order('id')
    .range(from, to);
  if (error) {
    if (isRangeNotSatisfiable(error)) return { rows: [], total: 0 };
    throw error;
  }
  return { rows: data ?? [], total: count ?? 0 };
}

export interface AssetCounts {
  total: number;
  active: number;
  borrowable: number;
  attention: number;
}

/** Card figures over every asset of the estate, independent of the page on screen. */
export async function getAssetCounts(estateId: string): Promise<AssetCounts> {
  const head = () => supabase.from('assets').select('id', { count: 'exact', head: true }).eq('estate_id', estateId);
  const [total, active, borrowable, attention] = await Promise.all([
    head(),
    head().eq('is_active', true),
    head().eq('is_borrowable', true),
    head().in('condition', ['damaged', 'lost']),
  ]);
  for (const result of [total, active, borrowable, attention]) {
    if (result.error) throw result.error;
  }
  return {
    total: total.count ?? 0,
    active: active.count ?? 0,
    borrowable: borrowable.count ?? 0,
    attention: attention.count ?? 0,
  };
}

export async function getAsset(estateId: string, assetId: string) {
  const { data, error } = await supabase.from('assets').select('*')
    .eq('estate_id', estateId).eq('id', assetId).eq('is_active', true).maybeSingle();
  if (error) throw error;
  return data;
}

export async function listAssetContacts(estateId: string) {
  const { data, error } = await supabase.from('profiles').select('id, full_name')
    .eq('estate_id', estateId).is('anonymized_at', null).order('full_name');
  if (error) throw error;
  return data;
}

export async function getAssetPhotoUrls(paths: string[], expiresIn = 3600) {
  const { data, error } = await supabase.storage.from('media').createSignedUrls(paths, expiresIn);
  if (error) throw error;
  return data;
}

const photoExtensions = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);
export const assetPhotoMimeTypes = [...photoExtensions.keys()];
export const assetPhotoMaxBytes = 2 * 1024 * 1024;
export const assetSelectClass =
  'sp-focus min-h-[44px] w-full rounded-[10px] border border-border-control bg-surface px-3 py-2 text-base text-text';

export async function withAssetPhotos<T>(
  prefix: string,
  files: File[],
  save: (paths: string[]) => Promise<T>,
) {
  const uploaded: string[] = [];
  try {
    for (const file of files) {
      const extension = photoExtensions.get(file.type);
      if (!extension || file.size > assetPhotoMaxBytes) throw new Error('Invalid asset photo');
      const path = `${prefix}/${crypto.randomUUID()}.${extension}`;
      const { error } = await supabase.storage.from('media').upload(path, file);
      if (error) throw error;
      uploaded.push(path);
    }
    return await save(uploaded);
  } catch (error) {
    if (uploaded.length) await supabase.storage.from('media').remove(uploaded);
    throw error;
  }
}

export async function saveAsset(estateId: string, asset: Asset | null, draft: AssetDraft, files: File[]) {
  const id = asset?.id ?? crypto.randomUUID();
  const previousPaths = asset?.photo_paths ?? [];

  await withAssetPhotos(`${estateId}/assets/${id}`, files, async (paths) => {
    const photo_paths = [...(draft.photo_paths ?? []), ...paths];
    const request = asset
      ? supabase.from('assets').update({ ...draft, photo_paths }).eq('estate_id', estateId).eq('id', id)
      : supabase.from('assets').insert({ ...draft, id, estate_id: estateId, photo_paths });
    const { error } = await request.select('id').single();
    if (error) throw error;

    const removed = previousPaths.filter((path) => !photo_paths.includes(path));
    if (removed.length) await supabase.storage.from('media').remove(removed);
  });
}
