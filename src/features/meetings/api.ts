import type { EventRow } from '@/features/events/api';
import type { Database, Json } from '@/lib/database.types';
import { supabase } from '@/lib/supabase';

type MeetingsDb = Database['public'];
export type Minutes = MeetingsDb['Tables']['meeting_minutes']['Row'];
export type MeetingAction = MeetingsDb['Tables']['meeting_action_items']['Row'];
export type MeetingAttendee = MeetingsDb['Functions']['list_meeting_attendees']['Returns'][number];
export type MeetingAttachment = MeetingsDb['Tables']['meeting_attachments']['Row'];

export const ATTACHMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

export function lines(value: string) {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

export function getTextItems(value: Json, key: 'title' | 'text') {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) =>
    item && typeof item === 'object' && !Array.isArray(item) && typeof item[key] === 'string'
      ? [item[key]]
      : [],
  );
}

export async function listMeetingInvitees() {
  const { data, error } = await supabase.rpc('list_meeting_invitees');
  if (error) throw error;
  return data;
}

export async function listMeetingAttendees(id: string) {
  const { data, error } = await supabase.rpc('list_meeting_attendees', { p_event_id: id });
  if (error) throw error;
  return data;
}

export async function inviteToMeeting(id: string, users: string[]) {
  const { data, error } = await supabase.rpc('invite_to_meeting', {
    p_event_id: id,
    p_user_ids: users,
  });
  if (error) throw error;
  return data;
}

export async function getMinutes(estate: string, id: string) {
  const { data, error } = await supabase
    .from('meeting_minutes')
    .select('*')
    .eq('estate_id', estate)
    .eq('event_id', id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function getMeetingActions(estate: string, id: string) {
  const { data, error } = await supabase
    .from('meeting_action_items')
    .select('*')
    .eq('estate_id', estate)
    .eq('event_id', id)
    .order('created_at');
  if (error) throw error;
  return data;
}

export async function saveMinutes(
  id: string,
  summary: string,
  decisions: string[],
  attendees: string[],
) {
  const { error } = await supabase.rpc('save_meeting_minutes', {
    p_event_id: id,
    p_summary: summary,
    p_decisions: decisions.map((text) => ({ text })),
    p_present_user_ids: attendees,
  });
  if (error) throw error;
}

export async function addAction(id: string, title: string, assignee: string, due: string) {
  const { error } = await supabase.rpc('add_meeting_action_item', {
    p_event_id: id,
    p_title: title,
    p_assignee: assignee,
    p_due_date: due,
  });
  if (error) throw error;
}

export async function listMyMeetingActions() {
  const { data, error } = await supabase.rpc('list_my_meeting_actions');
  if (error) throw error;
  return data;
}

export async function completeAction(id: string) {
  const { error } = await supabase.rpc('complete_action_item', { p_id: id });
  if (error) throw error;
}

export async function publishMinutes(event: EventRow, minutes: Minutes, document: Blob) {
  const docId = crypto.randomUUID();
  const path = event.estate_id + '/' + docId + '/' + event.id + '.pdf';
  const bucket = supabase.storage.from('documents');
  const upload = await bucket.upload(path, document, { contentType: 'application/pdf' });
  if (upload.error) throw upload.error;
  const { error } = await supabase.rpc('publish_minutes', {
    p_event_id: event.id,
    p_document_id: docId,
    p_minutes_updated_at: minutes.updated_at,
    p_event_updated_at: event.updated_at,
  });
  if (error) {
    await bucket.remove([path]);
    throw error;
  }
}

export async function listMeetingAttachments(estate: string, id: string) {
  const { data, error } = await supabase
    .from('meeting_attachments')
    .select('*')
    .eq('estate_id', estate)
    .eq('event_id', id)
    .order('created_at');
  if (error) throw error;
  return data;
}

export async function uploadMeetingAttachment(event: EventRow, file: File) {
  if (!ATTACHMENT_TYPES.includes(file.type) || file.size > ATTACHMENT_MAX_BYTES)
    throw new Error('meetings.attachment_invalid');
  const extension = file.type === 'image/jpeg' ? 'jpg' : file.type.split('/')[1];
  const path = event.estate_id + '/' + event.id + '/' + crypto.randomUUID() + '.' + extension;
  const bucket = supabase.storage.from('meeting-attachments');
  const uploaded = await bucket.upload(path, file);
  if (uploaded.error) throw uploaded.error;
  const { error } = await supabase.from('meeting_attachments').insert({
    estate_id: event.estate_id,
    event_id: event.id,
    file_path: path,
    label: file.name.slice(0, 200),
  });
  if (error) {
    await bucket.remove([path]);
    throw error;
  }
}

export async function downloadMeetingAttachment(file: MeetingAttachment) {
  const { data, error } = await supabase.storage
    .from('meeting-attachments')
    .createSignedUrl(file.file_path, 120, { download: file.label });
  if (error) throw error;
  const anchor = document.createElement('a');
  anchor.href = data.signedUrl;
  anchor.click();
}
