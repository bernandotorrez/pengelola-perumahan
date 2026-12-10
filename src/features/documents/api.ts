import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

export type DocumentFolderRow = Database['public']['Tables']['document_folders']['Row'];
export type DocumentRow = Database['public']['Tables']['documents']['Row'];
export type DocAccessLevel = Database['public']['Enums']['doc_access_level'];
export type AppRole = Database['public']['Enums']['app_role'];

export async function listDocumentFolders(): Promise<DocumentFolderRow[]> {
  const { data, error } = await supabase
    .from('document_folders')
    .select('*')
    .order('sort_order')
    .order('name');
  if (error) throw error;
  return data ?? [];
}

export async function listDocuments(folderId?: string): Promise<DocumentRow[]> {
  let query = supabase
    .from('documents')
    .select('*')
    .is('archived_at', null)
    .order('doc_date', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false });

  if (folderId && folderId !== 'all') {
    query = query.eq('folder_id', folderId);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

export async function createDocumentSignedUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from('documents').createSignedUrl(path, 300);
  if (error || !data?.signedUrl) {
    throw error ?? new Error('common.not_found');
  }
  return data.signedUrl;
}

export async function uploadDocumentFile(input: {
  estateId: string;
  folderId: string;
  title: string;
  description?: string;
  accessLevel: DocAccessLevel;
  accessRoles?: AppRole[];
  docDate?: string | null;
  file: File | Blob;
  fileName: string;
  mimeType: string;
}): Promise<DocumentRow> {
  const docId = crypto.randomUUID();
  const ext = input.fileName.split('.').pop()?.toLowerCase() || 'pdf';
  const filePath = `${input.estateId}/${docId}/${crypto.randomUUID()}.${ext}`;

  const { error: uploadErr } = await supabase.storage.from('documents').upload(filePath, input.file, {
    contentType: input.mimeType || 'application/pdf',
    upsert: false,
  });
  if (uploadErr) throw uploadErr;

  const sizeBytes = input.file instanceof File ? input.file.size : input.file.size;

  const { data, error } = await supabase
    .from('documents')
    .insert({
      id: docId,
      estate_id: input.estateId,
      folder_id: input.folderId,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      access_level: input.accessLevel,
      access_roles: input.accessLevel === 'restricted' ? (input.accessRoles ?? []) : [],
      file_path: filePath,
      mime_type: input.mimeType || 'application/pdf',
      size_bytes: sizeBytes,
      doc_date: input.docDate || null,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}
