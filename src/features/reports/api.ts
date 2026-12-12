import type { Database, Enums } from '@/lib/database.types';
import { AppError, toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

export const reportCategories = [
  'cleanliness',
  'security',
  'broken_facility',
  'street_light',
  'drainage',
  'public_order',
  'noise',
  'animal',
  'other',
] as const satisfies readonly Enums<'report_category'>[];

const PAGE_SIZE = 20;
const PHOTO_BUCKET = 'report-photos';
const PHOTO_LIMIT = 1024 * 1024;
type ReportRpc = Database['public']['Functions']['list_reports'];
export type Report = ReportRpc['Returns'][number];
type Cursor = Pick<Report, 'id' | 'created_at'>;
export type ReportFilters = Pick<ReportRpc['Args'], 'p_rt_id' | 'p_category' | 'p_status'>;
export type ReportScope = 'mine' | 'nearby' | 'staff';

export async function listReports(
  scope: ReportScope,
  before: Cursor | null,
  filters?: ReportFilters,
) {
  const { data, error } = await supabase.rpc('list_reports', {
    p_scope: scope,
    p_limit: PAGE_SIZE + 1,
    p_before: before?.created_at,
    p_before_id: before?.id,
    ...filters,
  });
  if (error) throw toAppError(error);
  const rows = data.slice(0, PAGE_SIZE);
  const last = rows.at(-1);
  return {
    rows,
    next:
      data.length > PAGE_SIZE && last ? { id: last.id, created_at: last.created_at } : undefined,
  };
}

export async function readReport(id: string, staff: boolean) {
  const { data, error } = await supabase.rpc('list_reports', { p_scope: 'detail', p_id: id });
  if (error) throw toAppError(error);
  const report = data.at(0);
  if (staff && report && !report.can_manage) throw new AppError('FORBIDDEN', 'errors.forbidden');
  return report ?? null;
}

export async function readReportThread(estateId: string, reportId: string) {
  const [comments, events] = await Promise.all([
    supabase
      .from('report_comments')
      .select('id,body,is_internal,created_at')
      .eq('estate_id', estateId)
      .eq('report_id', reportId)
      .order('created_at')
      .order('id'),
    supabase
      .from('report_events')
      .select('id,from_status,to_status,created_at')
      .eq('estate_id', estateId)
      .eq('report_id', reportId)
      .order('created_at')
      .order('id'),
  ]);
  if (comments.error) throw toAppError(comments.error);
  if (events.error) throw toAppError(events.error);
  return { comments: comments.data, events: events.data };
}

export async function addReportComment(id: string, body: string, internal: boolean) {
  const { error } = await supabase.rpc('add_report_comment', {
    p_report_id: id,
    p_body: body,
    p_internal: internal,
  });
  if (error) throw toAppError(error);
}

export async function listReportingUnits(estateId: string, unitIds: string[]) {
  const { data, error } = await supabase
    .from('units')
    .select('id,label')
    .eq('estate_id', estateId)
    .in('id', unitIds)
    .order('label');
  if (error) throw toAppError(error);
  return data;
}

async function uploadReportPhoto(estateId: string, reportId: string, image: File) {
  const { default: compress } = await import('browser-image-compression');
  let photo: File;
  try {
    photo = await compress(image, {
      maxSizeMB: 1,
      maxWidthOrHeight: 1600,
      fileType: 'image/jpeg',
      useWebWorker: true,
      preserveExif: false,
    });
  } catch (error) {
    throw new AppError('INVALID_PHOTO', 'reports.invalid_photo', error);
  }
  if (photo.type !== 'image/jpeg' || photo.size < 1 || photo.size > PHOTO_LIMIT) {
    throw new AppError('INVALID_PHOTO', 'reports.invalid_photo');
  }
  const path = `${estateId}/${reportId}/${crypto.randomUUID()}.jpg`;
  const { error } = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(path, photo, { upsert: false });
  if (error) throw toAppError(error);
  return path;
}

type CreateReportInput = Omit<
  Database['public']['Functions']['create_report']['Args'],
  'p_photo_paths'
>;

export async function submitReport(estateId: string, input: CreateReportInput, images: File[]) {
  const uploaded: string[] = [];
  try {
    for (const image of images) uploaded.push(await uploadReportPhoto(estateId, input.p_id, image));
    const { data, error } = await supabase.rpc('create_report', {
      ...input,
      p_photo_paths: uploaded,
    });
    if (error) throw toAppError(error);
    return data;
  } finally {
    // Storage only permits deleting files that were never attached, including retries after an ambiguous response.
    if (uploaded.length)
      await supabase.storage
        .from(PHOTO_BUCKET)
        .remove(uploaded)
        .catch(() => undefined);
  }
}

export async function readReportPhotoUrls(paths: string[]) {
  const { data, error } = await supabase.storage.from(PHOTO_BUCKET).createSignedUrls(paths, 300);
  if (error) throw toAppError(error);
  return data.map((item) => item.signedUrl || null);
}

export const reportStatuses = ['new', 'in_progress', 'resolved', 'rejected'] as const;

export async function listReportRts(estateId: string) {
  const { data, error } = await supabase
    .from('rts')
    .select('id, name')
    .eq('estate_id', estateId)
    .order('number');
  if (error) throw toAppError(error);
  return data;
}

export async function listReportAssignees(id: string) {
  const { data, error } = await supabase.rpc('list_report_assignees', { p_report_id: id });
  if (error) throw toAppError(error);
  return data;
}

export async function assignReport(id: string, userId: string) {
  const { error } = await supabase.rpc('assign_report', {
    p_report_id: id,
    p_user_id: userId || undefined,
  });
  if (error) throw toAppError(error);
}

export async function updateReportStatus(id: string, status: Enums<'report_status'>, note: string) {
  const { error } = await supabase.rpc('update_report_status', {
    p_report_id: id,
    p_status: status,
    p_note: note,
  });
  if (error) throw toAppError(error);
}

export async function rateReport(id: string, rating: number, comment: string) {
  const { error } = await supabase.rpc('rate_report', {
    p_report_id: id,
    p_rating: rating,
    p_comment: comment,
  });
  if (error) throw toAppError(error);
}
