const ANDROID_PACKAGE = 'com.connect.enduser';

export const HIK_CONNECT_STORES = {
  android: `https://play.google.com/store/apps/details?id=${ANDROID_PACKAGE}`,
  ios: 'https://apps.apple.com/id/app/hik-connect-for-end-user/id1087803190',
  official: 'https://appstore.hikvision.com/',
};

export function safeCameraUrl(value: string | null, vendorOnly = false): string | null {
  const trimmed = value?.trim();
  if (!trimmed || !/^https:\/\/[^\\\s]+$/i.test(trimmed)) return null;

  try {
    const url = new URL(trimmed);
    if (url.username || url.password || url.hostname.startsWith('[')) return null;
    if (vendorOnly && (url.port || !/(?:^|\.)(hik-connect|hikvision)\.com$/.test(url.hostname))) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function hikConnectHref(appLink: string | null, userAgent: string): string {
  const configured = safeCameraUrl(appLink, true);
  if (configured) return configured;

  if (/Android/i.test(userAgent)) {
    const fallback = encodeURIComponent(HIK_CONNECT_STORES.android);
    return `intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=${ANDROID_PACKAGE};S.browser_fallback_url=${fallback};end`;
  }

  return /iPhone|iPad|iPod/i.test(userAgent) ? HIK_CONNECT_STORES.ios : HIK_CONNECT_STORES.official;
}
