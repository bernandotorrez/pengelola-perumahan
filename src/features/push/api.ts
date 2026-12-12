import { supabase } from '@/lib/supabase';
import type { PushPlatform } from './registration';

export async function registerDeviceToken(
  token: string,
  platform: PushPlatform,
  appVersion: string | null = null,
): Promise<void> {
  const { error } = await supabase.rpc('register_device_token', {
    p_token: token,
    p_platform: platform,
    p_app_version: appVersion ?? undefined,
  });
  if (error) throw error;
}

export async function unregisterDeviceToken(token: string): Promise<void> {
  const { error } = await supabase.rpc('unregister_device_token', { p_token: token });
  if (error) throw error;
}
