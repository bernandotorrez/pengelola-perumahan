import { FunctionsHttpError } from '@supabase/supabase-js';
import { AppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

async function functionErrorKey(error: unknown, fallback: string): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    const body: unknown = await error.context.json().catch(() => null);
    if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') {
      return body.error;
    }
  }
  return fallback;
}

export function exportFileName(now: Date = new Date(), extension: 'json' | 'pdf' = 'json'): string {
  return `data-saya-satupagar-${now.toISOString().slice(0, 10)}.${extension}`;
}

export async function requestMyDataExport(): Promise<unknown> {
  const { data, error } = await supabase.functions.invoke('export-my-data', { method: 'POST' });
  if (error) {
    throw new AppError('EXPORT_FAILED', await functionErrorKey(error, 'privacy_tools.export_failed'));
  }
  return data;
}

/** Hands the JSON to the browser as a file. The data only ever lives in memory and the user's download. */
export function saveJsonDownload(data: unknown, fileName: string): void {
  saveBlobDownload(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), fileName);
}

export function saveBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function deleteMyAccount(password: string): Promise<void> {
  const { error } = await supabase.functions.invoke('delete-my-account', {
    method: 'POST',
    body: { password },
  });
  if (error) {
    throw new AppError('DELETE_FAILED', await functionErrorKey(error, 'privacy_tools.delete_failed'));
  }
}

/** Message key for a failed export; the hourly limit (HTTP 429) gets its own wording. */
export function exportErrorMessageKey(error: unknown): string {
  return error instanceof AppError && error.messageKey === 'privacy_tools.export_rate_limited'
    ? 'privacy_tools.export_rate_limited'
    : 'privacy_tools.export_failed';
}

/** Fetches the export and renders it as a PDF in the browser. The PDF code is only loaded on demand. */
export async function buildMyDataPdf(): Promise<Blob> {
  const data = await requestMyDataExport();
  const { generateDataExportPdfBlob } = await import('./DataExportPdf');
  return generateDataExportPdfBlob(data);
}

const DELETE_ERROR_KEYS: Record<string, string> = {
  'privacy_tools.wrong_password': 'privacy_tools.wrong_password',
  'privacy_tools.password_required': 'privacy_tools.password_required',
  'auth.mfa_required': 'privacy_tools.mfa_required',
  'roles.last_super_admin': 'privacy_tools.last_super_admin',
};

export function deleteErrorMessageKey(error: unknown): string {
  const key = error instanceof AppError ? error.messageKey : '';
  return DELETE_ERROR_KEYS[key] ?? 'privacy_tools.delete_failed';
}
