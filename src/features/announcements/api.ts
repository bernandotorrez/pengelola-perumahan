import type { Database } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

export type AnnouncementRow = Database['public']['Tables']['announcements']['Row'];
export type AnnouncementCategory = Database['public']['Enums']['announcement_category'];
export type AudienceType = Database['public']['Enums']['audience_type'];
export type AppRole = Database['public']['Enums']['app_role'];

export async function listAnnouncements(): Promise<AnnouncementRow[]> {
  const { data, error } = await supabase
    .from('announcements')
    .select('*')
    .order('is_pinned', { ascending: false })
    .order('published_at', { ascending: false, nullsFirst: true })
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data ?? [];
}

export async function getAnnouncementById(id: string): Promise<AnnouncementRow | null> {
  const { data, error } = await supabase
    .from('announcements')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (error) throw error;
  return data;
}

export async function listMyAnnouncementReads(): Promise<string[]> {
  const { data, error } = await supabase.from('announcement_reads').select('announcement_id');
  if (error) throw error;
  return (data ?? []).map((r) => r.announcement_id);
}

export interface SaveAnnouncementInput {
  id: string;
  estateId: string;
  title: string;
  bodyMd: string;
  category: AnnouncementCategory;
  audienceType: AudienceType;
  audienceRtIds: string[];
  audienceBlockIds?: string[];
  audienceRoles?: AppRole[];
  attachmentPaths: string[];
  isPinned: boolean;
  sendPush: boolean;
  publishAt?: string | null;
  expiresAt?: string | null;
}

export async function saveAnnouncementDraft(input: SaveAnnouncementInput) {
  const { error } = await supabase.from('announcements').insert({
    id: input.id,
    estate_id: input.estateId,
    title: input.title.trim(),
    body_md: input.bodyMd,
    category: input.category,
    audience_type: input.audienceType,
    audience_rt_ids: input.audienceType === 'rts' ? input.audienceRtIds : [],
    audience_block_ids: input.audienceType === 'blocks' ? (input.audienceBlockIds ?? []) : [],
    audience_roles: input.audienceType === 'roles' ? (input.audienceRoles ?? []) : [],
    attachment_paths: input.attachmentPaths,
    is_pinned: input.isPinned,
    send_push: input.sendPush,
    expires_at: input.expiresAt ?? null,
    status: 'draft',
  });
  if (error) throw error;
}

export async function publishExistingAnnouncement(id: string, publishAt?: string | null) {
  const { error } = await supabase.rpc('publish_announcement', {
    p_id: id,
    p_publish_at: publishAt ?? undefined,
  });
  if (error) throw error;
}

export async function createAndPublishAnnouncement(input: SaveAnnouncementInput) {
  await saveAnnouncementDraft(input);
  await publishExistingAnnouncement(input.id, input.publishAt);
}

export async function archiveAnnouncement(id: string) {
  const { error } = await supabase
    .from('announcements')
    .update({ status: 'archived', is_pinned: false })
    .eq('id', id);
  if (error) throw error;
}

export async function uploadAnnouncementAttachment(
  estateId: string,
  announcementId: string,
  file: File,
): Promise<string> {
  const ext = file.name.split('.').pop()?.toLowerCase() || 'bin';
  const path = `${estateId}/${announcementId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from('announcement-files').upload(path, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function createAnnouncementAttachmentUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from('announcement-files')
    .createSignedUrl(path, 300);
  if (error || !data?.signedUrl) {
    throw error ?? new Error('common.not_found');
  }
  return data.signedUrl;
}

export async function getAnnouncementReadStats(id: string) {
  const { data, error } = await supabase.rpc('get_announcement_read_stats', { p_id: id });
  if (error) throw error;
  return data as unknown as { read_users: number; read_units: number; audience_units: number };
}

export async function markAnnouncementRead(id: string) {
  const { error } = await supabase.rpc('mark_announcement_read', { p_id: id });
  if (error) throw error;
}
