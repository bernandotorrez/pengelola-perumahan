import type { Enums, Tables } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

export type BusinessCategory = Enums<'business_category'>;
export type Business = Tables<'businesses'>;
export type Product = Tables<'business_products'>;
export type BusinessFields = Pick<
  Business,
  'name' | 'category' | 'description' | 'whatsapp' | 'instagram' | 'open_hours' | 'delivers'
>;
export type ProductFields = Pick<
  Product,
  'name' | 'description' | 'price' | 'price_is_starting' | 'is_available'
>;

const DIRECTORY_PAGE_SIZE = 24;
const DIRECTORY_FIELDS =
  'id,name,category,description,logo_path,photo_paths,whatsapp,instagram,open_hours,delivers';
const MANAGEMENT_FIELDS =
  `${DIRECTORY_FIELDS},estate_id,owner_id,unit_id,status,rejection_reason,updated_at` as const;

export type DirectoryBusiness = Pick<
  Business,
  | 'id'
  | 'name'
  | 'category'
  | 'description'
  | 'logo_path'
  | 'photo_paths'
  | 'whatsapp'
  | 'instagram'
  | 'open_hours'
  | 'delivers'
>;
export type ManagedBusiness = DirectoryBusiness &
  Pick<
    Business,
    'estate_id' | 'owner_id' | 'unit_id' | 'status' | 'rejection_reason' | 'updated_at'
  >;

export async function listDirectory(
  estateId: string,
  category: BusinessCategory | '',
  search: string,
  page: number,
) {
  const from = page * DIRECTORY_PAGE_SIZE;
  let request = supabase
    .from('businesses')
    .select(DIRECTORY_FIELDS)
    .eq('estate_id', estateId)
    .eq('status', 'active')
    .order('name')
    .order('id')
    .range(from, from + DIRECTORY_PAGE_SIZE);
  if (category) request = request.eq('category', category);
  if (search) request = request.textSearch('search', search, { config: 'simple', type: 'plain' });
  const { data, error } = await request;
  if (error) throw error;
  return {
    businesses: data.slice(0, DIRECTORY_PAGE_SIZE),
    nextPage: data.length > DIRECTORY_PAGE_SIZE ? page + 1 : undefined,
  };
}

export async function getDirectoryBusiness(estateId: string, businessId: string) {
  const { data, error } = await supabase
    .from('businesses')
    .select(DIRECTORY_FIELDS)
    .eq('estate_id', estateId)
    .eq('id', businessId)
    .eq('status', 'active')
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function listOwnedBusinesses(estateId: string, ownerId: string) {
  const { data, error } = await supabase
    .from('businesses')
    .select(MANAGEMENT_FIELDS)
    .eq('estate_id', estateId)
    .eq('owner_id', ownerId)
    .order('updated_at', { ascending: false })
    .order('id');
  if (error) throw error;
  return data;
}

export async function listBusinessesForReview(estateId: string) {
  const { data, error } = await supabase
    .from('businesses')
    .select(MANAGEMENT_FIELDS)
    .eq('estate_id', estateId)
    .eq('status', 'pending_review')
    .order('updated_at')
    .order('id');
  if (error) throw error;
  return data;
}

export async function listBusinessProducts(estateId: string, businessId: string) {
  const { data, error } = await supabase
    .from('business_products')
    .select('*')
    .eq('estate_id', estateId)
    .eq('business_id', businessId)
    .order('sort_order')
    .order('created_at')
    .order('id');
  if (error) throw error;
  return data;
}

export async function listBusinessUnits(estateId: string, occupiedUnitIds: string[]) {
  if (!occupiedUnitIds.length) return [];
  const { data, error } = await supabase
    .from('units')
    .select('id,label')
    .eq('estate_id', estateId)
    .in('id', occupiedUnitIds)
    .order('label')
    .order('id');
  if (error) throw error;
  return data;
}

export async function createBusiness(
  estateId: string,
  ownerId: string,
  unitId: string,
  fields: BusinessFields,
) {
  const { data, error } = await supabase
    .from('businesses')
    .insert({ ...fields, estate_id: estateId, owner_id: ownerId, unit_id: unitId })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export async function updateBusiness(estateId: string, businessId: string, fields: BusinessFields) {
  const { error } = await supabase
    .from('businesses')
    .update(fields)
    .eq('estate_id', estateId)
    .eq('id', businessId)
    .select('id')
    .single();
  if (error) throw error;
}

export async function deleteBusiness(business: ManagedBusiness) {
  const products = await listBusinessProducts(business.estate_id, business.id);
  const { error } = await supabase
    .from('businesses')
    .delete()
    .eq('estate_id', business.estate_id)
    .eq('id', business.id)
    .select('id')
    .single();
  if (error) throw error;
  await removePhotos([
    business.logo_path,
    ...business.photo_paths,
    ...products.map((product) => product.photo_path),
  ]);
}

export async function submitBusiness(businessId: string) {
  const { error } = await supabase.rpc('submit_business_for_review', { p_business_id: businessId });
  if (error) throw error;
}

export async function setBusinessOwnerStatus(businessId: string, status: 'draft' | 'inactive') {
  const { error } = await supabase.rpc('set_business_owner_status', {
    p_business_id: businessId,
    p_status: status,
  });
  if (error) throw error;
}

export async function moderateBusiness(
  businessId: string,
  decision: 'active' | 'rejected',
  reason?: string,
) {
  const { error } = await supabase.rpc('moderate_business', {
    p_business_id: businessId,
    p_decision: decision,
    p_reason: reason,
  });
  if (error) throw error;
}

const PHOTO_EXTENSIONS: Readonly<Partial<Record<string, string>>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const PHOTO_MIME_TYPES = Object.keys(PHOTO_EXTENSIONS);
export const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
export type BusinessPhoto = File | string | null;

async function uploadPhoto(business: ManagedBusiness, file: File) {
  const extension = PHOTO_EXTENSIONS[file.type];
  if (!extension) throw new Error('business.invalid_photo');
  const { default: compress } = await import('browser-image-compression');
  const compressed = await compress(file, {
    maxSizeMB: 1.9,
    maxWidthOrHeight: 1600,
    fileType: file.type,
    useWebWorker: false,
  });
  const path = `${business.estate_id}/umkm/${business.id}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from('media').upload(path, compressed, {
    contentType: file.type,
    upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function getBusinessPhotoUrl(path: string) {
  const { data, error } = await supabase.storage.from('media').createSignedUrl(path, 300);
  if (error) throw error;
  return data.signedUrl;
}

async function removePhotos(paths: (string | null)[]) {
  const names = [...new Set(paths.filter((path): path is string => Boolean(path)))];
  if (names.length) await supabase.storage.from('media').remove(names);
}

async function resolvePhoto(business: ManagedBusiness, photo: BusinessPhoto, uploaded: string[]) {
  if (!(photo instanceof File)) return photo;
  const path = await uploadPhoto(business, photo);
  uploaded.push(path);
  return path;
}

export async function saveBusinessGallery(
  business: ManagedBusiness,
  logo: BusinessPhoto,
  photos: (string | File)[],
) {
  const uploaded: string[] = [];
  const photoPaths: string[] = [];
  let logoPath: string | null;
  try {
    logoPath = await resolvePhoto(business, logo, uploaded);
    for (const photo of photos) {
      const path = await resolvePhoto(business, photo, uploaded);
      if (path) photoPaths.push(path);
    }
    // Reject stale gallery updates so a concurrent edit cannot discard newly attached images.
    const { error } = await supabase
      .from('businesses')
      .update({ logo_path: logoPath, photo_paths: photoPaths })
      .eq('estate_id', business.estate_id)
      .eq('id', business.id)
      .eq('updated_at', business.updated_at)
      .select('id')
      .single();
    if (error) throw error;
  } catch (error) {
    await removePhotos(uploaded);
    throw error;
  }
  const attached = new Set([logoPath, ...photoPaths]);
  await removePhotos(
    [business.logo_path, ...business.photo_paths].filter((path) => !attached.has(path)),
  );
}

export async function saveBusinessProduct(
  business: ManagedBusiness,
  product: Product | null,
  fields: ProductFields,
  photo: BusinessPhoto,
) {
  const uploaded: string[] = [];
  let path: string | null;
  try {
    path = await resolvePhoto(business, photo, uploaded);
    const request = product
      ? supabase
          .from('business_products')
          .update({ ...fields, photo_path: path })
          .eq('estate_id', business.estate_id)
          .eq('business_id', business.id)
          .eq('id', product.id)
          .eq('updated_at', product.updated_at)
      : supabase.from('business_products').insert({
          ...fields,
          photo_path: path,
          estate_id: business.estate_id,
          business_id: business.id,
        });
    const { error } = await request.select('id').single();
    if (error) throw error;
  } catch (error) {
    await removePhotos(uploaded);
    throw error;
  }
  if (product?.photo_path && product.photo_path !== path) await removePhotos([product.photo_path]);
}

export async function setProductAvailability(product: Product, available: boolean) {
  const { error } = await supabase
    .from('business_products')
    .update({ is_available: available })
    .eq('estate_id', product.estate_id)
    .eq('business_id', product.business_id)
    .eq('id', product.id)
    .select('id')
    .single();
  if (error) throw error;
}

export async function deleteBusinessProduct(product: Product) {
  const { data, error } = await supabase
    .from('business_products')
    .delete()
    .eq('estate_id', product.estate_id)
    .eq('business_id', product.business_id)
    .eq('id', product.id)
    .select('photo_path')
    .single();
  if (error) throw error;
  await removePhotos([data.photo_path]);
}
