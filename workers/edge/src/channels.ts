// Server copy of the Android notification channel contract (docs-mobile/09-push-notifikasi-dan-getar.md).
// The Flutter app creates the same channels at start-up in lib/core/notifications/channels.dart;
// IDs and vibration patterns must match.
//
// Android freezes a channel's sound and vibration once it exists on the phone, so changing a
// pattern needs a new ID (bump the _vN suffix and CHANNELS_VERSION) rather than an edit.

export const CHANNELS_VERSION = 1;

export type ChannelKey = 'panic' | 'security' | 'billing' | 'general';

export interface NotificationChannel {
  key: ChannelKey;
  /** Android channel ID, versioned. */
  id: string;
  /** Label shown in Android Settings > Notifications. */
  name: string;
  /** NotificationManager importance: 3 default, 4 high, 5 max. */
  importance: 3 | 4 | 5;
  /** Milliseconds: wait, vibrate, wait, vibrate, ... */
  vibrationPattern: readonly number[];
  /**
   * Data-only messages carry no `notification` block, so the app builds the notification itself
   * (needed for the full-screen, repeating panic alarm).
   */
  dataOnly: boolean;
  /** Urgent messages use FCM high priority and a short TTL. */
  urgent: boolean;
}

export const CHANNELS: Record<ChannelKey, NotificationChannel> = {
  panic: {
    key: 'panic',
    id: 'panic_v1',
    name: 'Darurat',
    importance: 5,
    vibrationPattern: [0, 1000, 400, 1000, 400, 1000, 400, 2000],
    dataOnly: true,
    urgent: true,
  },
  security: {
    key: 'security',
    id: 'security_v1',
    name: 'Tamu & keamanan',
    importance: 4,
    vibrationPattern: [0, 400, 200, 400, 200, 400],
    dataOnly: false,
    urgent: true,
  },
  billing: {
    key: 'billing',
    id: 'billing_v1',
    name: 'Tagihan & pembayaran',
    importance: 4,
    vibrationPattern: [0, 300, 150, 300],
    dataOnly: false,
    urgent: false,
  },
  general: {
    key: 'general',
    id: 'general_v1',
    name: 'Info & kegiatan',
    importance: 3,
    vibrationPattern: [0, 250, 150, 250],
    dataOnly: false,
    urgent: false,
  },
};

export function isChannelKey(value: unknown): value is ChannelKey {
  return typeof value === 'string' && Object.hasOwn(CHANNELS, value);
}

/** Maps `notifications.category` (docs/04-database-schema.md §6) to a channel. */
export function channelForCategory(category: string | null | undefined): NotificationChannel {
  switch (category) {
    case 'panic':
      return CHANNELS.panic;
    case 'visitor':
    case 'security':
      return CHANNELS.security;
    case 'billing':
    case 'payment':
      return CHANNELS.billing;
    default:
      return CHANNELS.general;
  }
}
