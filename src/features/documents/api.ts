import { z } from '@/lib/zod';
import type { Database } from '@/lib/database.types';
import { AppError, toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { fileExtension, resolveDocumentMime, validateDocumentFile } from './files';

export type DocumentFolderRow = Database['public']['Tables']['document_folders']['Row'];
export type DocAccessLevel = Database['public']['Enums']['doc_access_level'];
export type AppRole = Database['public']['Enums']['app_role'];

/** Roles that can be listed on a restricted ("terbatas") document. */
export const RESTRICTABLE_ROLES = [
  'super_admin',
  'ketua_rw',
  'ketua_rt',
  'bendahara',
  'sekretaris',
  'koordinator_security',
  'security',
] as const satisfies readonly AppRole[];

/**
 * Generated RPC types mark nullable arguments that have no SQL default as required strings, and PostgREST
 * resolves functions by argument names, so a missing key would not match. This sends an explicit null.
 */
function nullableArg(value: string | null | undefined): string {
  return (value ? value : null) as string;
}

const MAX_TAGS = 10;
const MAX_TAG_LENGTH = 30;

const documentSchema = z.object({
  id: z.string(),
  folder_id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  tags: z.array(z.string()),
  access_level: z.enum(['residents', 'board', 'restricted']),
  access_roles: z.array(z.enum(RESTRICTABLE_ROLES)),
  current_version: z.number(),
  file_path: z.string(),
  file_name: z.string().nullable(),
  mime_type: z.string(),
  size_bytes: z.number(),
  doc_date: z.string().nullable(),
  uploaded_by: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type DocumentItem = z.infer<typeof documentSchema>;

const archivedDocumentSchema = documentSchema.extend({ archived_at: z.string() });
export type ArchivedDocumentItem = z.infer<typeof archivedDocumentSchema>;

const versionSchema = z.object({
  id: z.string(),
  version: z.number(),
  file_path: z.string(),
  file_name: z.string().nullable(),
  mime_type: z.string(),
  size_bytes: z.number(),
  note: z.string().nullable(),
  created_at: z.string(),
});
export type DocumentVersion = z.infer<typeof versionSchema>;

export interface DocumentSearchParams {
  query?: string;
  folderId?: string;
  year?: number;
}

/** Splits free text on commas and new lines, lower-cases, trims and removes duplicates. */
export function parseTags(input: string): string[] {
  const seen = new Set<string>();
  for (const part of input.split(/[,\n]/)) {
    const tag = part.replace(/\s+/g, ' ').trim().toLowerCase();
    if (tag) seen.add(tag);
  }
  return [...seen];
}

export const documentMetaSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, 'documents.errors.invalid_title')
      .max(200, 'documents.errors.invalid_title'),
    description: z.string().trim().max(2000, 'documents.errors.invalid_description'),
    folderId: z.string().min(1, 'documents.errors.folder_required'),
    tags: z
      .array(z.string().max(MAX_TAG_LENGTH, 'documents.errors.invalid_tags'))
      .max(MAX_TAGS, 'documents.errors.invalid_tags'),
    accessLevel: z.enum(['residents', 'board', 'restricted']),
    accessRoles: z.array(z.enum(RESTRICTABLE_ROLES)),
    docDate: z.string(),
  })
  .superRefine((value, ctx) => {
    if (value.accessLevel === 'restricted' && value.accessRoles.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['accessRoles'],
        message: 'documents.errors.roles_required',
      });
    }
  });
export type DocumentMeta = z.infer<typeof documentMetaSchema>;

/** First error message key per field, ready to feed `FormField error`. */
export function metaFieldErrors(input: unknown): Partial<Record<keyof DocumentMeta, string>> {
  const result = documentMetaSchema.safeParse(input);
  if (result.success) return {};
  const errors: Partial<Record<keyof DocumentMeta, string>> = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0] as keyof DocumentMeta | undefined;
    if (field && !errors[field]) errors[field] = issue.message;
  }
  return errors;
}

export async function listDocumentFolders(): Promise<DocumentFolderRow[]> {
  const { data, error } = await supabase
    .from('document_folders')
    .select('*')
    .order('sort_order')
    .order('name');
  if (error) throw toAppError(error);
  return data ?? [];
}

export async function searchDocuments(params: DocumentSearchParams = {}): Promise<DocumentItem[]> {
  const { data, error } = await supabase.rpc('search_documents', {
    p_query: params.query?.trim() || undefined,
    p_folder_id: params.folderId || undefined,
    p_year: params.year,
  });
  if (error) throw toAppError(error);
  return z.array(documentSchema).parse(data ?? []);
}

export async function listDocumentYears(): Promise<number[]> {
  const { data, error } = await supabase.rpc('list_document_years');
  if (error) throw toAppError(error);
  return z.array(z.number()).parse(data ?? []);
}

export async function listDocumentVersions(documentId: string): Promise<DocumentVersion[]> {
  const { data, error } = await supabase
    .from('document_versions')
    .select('id, version, file_path, file_name, mime_type, size_bytes, note, created_at')
    .eq('document_id', documentId)
    .order('version', { ascending: false });
  if (error) throw toAppError(error);
  return z.array(versionSchema).parse(data ?? []);
}

/** Short-lived download link (5 minutes, docs/05 §6). */
export async function createDocumentSignedUrl(path: string, downloadAs?: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from('documents')
    .createSignedUrl(path, 300, downloadAs ? { download: downloadAs } : undefined);
  if (error || !data?.signedUrl) {
    throw error ? toAppError(error) : new AppError('404', 'errors.not_found');
  }
  return data.signedUrl;
}

/** Fetches a file through a signed URL so the browser can embed it from a blob: URL. */
export async function fetchSignedBlob(signedUrl: string, mime: string): Promise<Blob> {
  const response = await fetch(signedUrl);
  if (!response.ok) throw new Error('common.not_found');
  const blob = await response.blob();
  return blob.type === mime ? blob : new Blob([blob], { type: mime });
}

interface UploadedDocumentFile {
  path: string;
  mime: string;
  size: number;
  fileName: string;
}

async function uploadDocumentObject(
  estateId: string,
  documentId: string,
  file: File | Blob,
  fileName: string,
  mimeOverride?: string,
): Promise<UploadedDocumentFile> {
  const problem = validateDocumentFile({ name: fileName, size: file.size });
  if (problem) throw new AppError('INVALID_FILE', problem.key);
  const mime = mimeOverride ?? resolveDocumentMime(fileName) ?? 'application/pdf';
  const path = `${estateId}/${documentId}/${crypto.randomUUID()}.${fileExtension(fileName)}`;
  const { error } = await supabase.storage
    .from('documents')
    .upload(path, file, { contentType: mime, upsert: false });
  if (error) throw toAppError(error);
  return { path, mime, size: file.size, fileName };
}

export interface CreateDocumentInput extends Omit<DocumentMeta, 'docDate'> {
  estateId: string;
  docDate?: string | null;
  file: File | Blob;
  fileName: string;
  mimeType?: string;
}

export async function createDocument(input: CreateDocumentInput): Promise<{ id: string }> {
  const documentId = crypto.randomUUID();
  const uploaded = await uploadDocumentObject(
    input.estateId,
    documentId,
    input.file,
    input.fileName,
    input.mimeType,
  );
  const { error } = await supabase.rpc('create_document', {
    p_document_id: documentId,
    p_folder_id: input.folderId,
    p_title: input.title,
    p_description: nullableArg(input.description),
    p_tags: input.tags,
    p_access_level: input.accessLevel,
    p_access_roles: input.accessLevel === 'restricted' ? input.accessRoles : [],
    p_doc_date: nullableArg(input.docDate),
    p_file_path: uploaded.path,
    p_file_name: uploaded.fileName,
    p_mime: uploaded.mime,
    p_size: uploaded.size,
  });
  if (error) {
    await supabase.storage.from('documents').remove([uploaded.path]);
    throw toAppError(error);
  }
  return { id: documentId };
}

/** Compatibility wrapper used by period close (finance report PDF). */
export async function uploadDocumentFile(input: {
  estateId: string;
  folderId: string;
  title: string;
  description?: string;
  accessLevel: DocAccessLevel;
  accessRoles?: AppRole[];
  tags?: string[];
  docDate?: string | null;
  file: File | Blob;
  fileName: string;
  mimeType?: string;
}): Promise<{ id: string }> {
  return createDocument({
    estateId: input.estateId,
    folderId: input.folderId,
    title: input.title,
    description: input.description ?? '',
    tags: input.tags ?? [],
    accessLevel: input.accessLevel,
    accessRoles: (input.accessRoles ?? []).filter((r): r is (typeof RESTRICTABLE_ROLES)[number] =>
      (RESTRICTABLE_ROLES as readonly string[]).includes(r),
    ),
    docDate: input.docDate,
    file: input.file,
    fileName: input.fileName,
    mimeType: input.mimeType,
  });
}

export async function updateDocument(documentId: string, meta: DocumentMeta): Promise<void> {
  const { error } = await supabase.rpc('update_document', {
    p_document_id: documentId,
    p_folder_id: meta.folderId,
    p_title: meta.title,
    p_description: nullableArg(meta.description),
    p_tags: meta.tags,
    p_access_level: meta.accessLevel,
    p_access_roles: meta.accessLevel === 'restricted' ? meta.accessRoles : [],
    p_doc_date: nullableArg(meta.docDate),
  });
  if (error) throw toAppError(error);
}

export async function addDocumentVersion(input: {
  estateId: string;
  documentId: string;
  file: File;
  note?: string;
}): Promise<number> {
  const uploaded = await uploadDocumentObject(
    input.estateId,
    input.documentId,
    input.file,
    input.file.name,
  );
  const { data, error } = await supabase.rpc('add_document_version', {
    p_document_id: input.documentId,
    p_file_path: uploaded.path,
    p_mime: uploaded.mime,
    p_size: uploaded.size,
    p_file_name: uploaded.fileName,
    p_note: input.note?.trim() || undefined,
  });
  if (error) {
    await supabase.storage.from('documents').remove([uploaded.path]);
    throw toAppError(error);
  }
  return data;
}

export async function archiveDocument(documentId: string): Promise<void> {
  const { error } = await supabase.rpc('archive_document', { p_document_id: documentId });
  if (error) throw toAppError(error);
}

/** Archived documents the caller may restore (managers only; the server applies the same visibility rule as archive). */
export async function listArchivedDocuments(folderId?: string): Promise<ArchivedDocumentItem[]> {
  const { data, error } = await supabase.rpc('list_archived_documents', {
    p_folder_id: folderId || undefined,
  });
  if (error) throw toAppError(error);
  return z.array(archivedDocumentSchema).parse(data ?? []);
}

export async function restoreDocument(documentId: string): Promise<void> {
  const { error } = await supabase.rpc('restore_document', { p_document_id: documentId });
  if (error) throw toAppError(error);
}

export async function createDocumentFolder(input: {
  estateId: string;
  name: string;
  defaultAccess: Exclude<DocAccessLevel, 'restricted'>;
}): Promise<void> {
  const { error } = await supabase.from('document_folders').insert({
    estate_id: input.estateId,
    name: input.name.trim(),
    default_access: input.defaultAccess,
  });
  if (error) throw toAppError(error);
}

export async function renameDocumentFolder(folderId: string, name: string): Promise<void> {
  const { error } = await supabase
    .from('document_folders')
    .update({ name: name.trim() })
    .eq('id', folderId);
  if (error) throw toAppError(error);
}
