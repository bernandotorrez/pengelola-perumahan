import type { Database } from '@/lib/database.types';
import { AppError, toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

type Functions = Database['public']['Functions'];
export type SwapRequestInput = Functions['request_shift_swap']['Args'];

const PHOTO_LIMIT = 1048576;
const PHOTO_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export async function listAttendanceShifts(estateId: string, userId: string) {
  const { data, error } = await supabase.from('security_shifts')
    .select('id,status,start_at,end_at,security_posts(name),shift_templates(name)')
    .eq('estate_id', estateId).eq('user_id', userId).in('status', ['scheduled', 'on_duty'])
    .or(`status.eq.on_duty,end_at.gte.${new Date().toISOString()}`)
    .order('start_at').limit(40);
  if (error) throw toAppError(error);
  return data;
}

export function readAttendancePosition(): Promise<GeolocationCoordinates> {
  return new Promise((resolve, reject) => {
    const geolocation = navigator.geolocation;
    const fail = () => reject(new AppError('LOCATION_REQUIRED', 'security_attendance.location_required'));
    if (!geolocation) {
      fail();
      return;
    }
    geolocation.getCurrentPosition(({ coords }) => resolve(coords), fail, {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 12_000,
    });
  });
}

export async function uploadAttendancePhoto(estateId: string, shiftId: string, file: File) {
  const extension = PHOTO_EXTENSIONS[file.type];
  if (!extension) {
    throw new AppError('INVALID_PHOTO', 'security_attendance.photo_format');
  }
  let photo: Blob = file;
  if (photo.size > PHOTO_LIMIT) {
    const { default: compress } = await import('browser-image-compression');
    photo = await compress(file, { maxSizeMB: 1, useWebWorker: true, fileType: file.type });
  }
  if (photo.size > PHOTO_LIMIT) {
    throw new AppError('INVALID_PHOTO', 'security_attendance.invalid_photo');
  }
  const path = `${estateId}/${shiftId}/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from('security-attendance').upload(path, photo, {
    contentType: file.type,
  });
  if (error) throw toAppError(error);
  return path;
}

export async function recordAttendance(
  action: 'in' | 'out',
  shiftId: string,
  photoPath: string,
  coords: GeolocationCoordinates,
) {
  const { error } = await supabase.rpc(action === 'in' ? 'security_check_in' : 'security_check_out', {
    p_shift_id: shiftId,
    p_photo_path: photoPath,
    p_lat: coords.latitude,
    p_lng: coords.longitude,
  });
  if (error) throw toAppError(error);
}

export async function listSwapRequests() {
  const { data, error } = await supabase.rpc('list_shift_swap_requests');
  if (error) throw toAppError(error);
  return data;
}

export async function requestSwap(input: SwapRequestInput) {
  const { error } = await supabase.rpc('request_shift_swap', input);
  if (error) throw toAppError(error);
}

export async function answerSwap(asCoordinator: boolean, requestId: string, approve: boolean) {
  const { error } = await supabase.rpc(asCoordinator ? 'decide_shift_swap' : 'respond_shift_swap', {
    p_request_id: requestId,
    p_approve: approve,
  });
  if (error) throw toAppError(error);
}

export async function readAttendanceSummary(period: string) {
  const { data, error } = await supabase.rpc('get_security_attendance_summary', { p_month: `${period}-01` });
  if (error) throw toAppError(error);
  return data;
}
