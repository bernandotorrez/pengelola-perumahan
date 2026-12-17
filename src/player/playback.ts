/**
 * Which way to play. Safari and iPhone play HLS themselves, and that path needs neither MediaSource nor CORS on
 * the stream, so it goes first; hls.js is for the browsers that cannot (Firefox, most Chrome).
 */
export function choosePlayback(support: { native: boolean; hlsJs: boolean }): 'native' | 'hlsjs' | 'none' {
  if (support.native) return 'native';
  return support.hlsJs ? 'hlsjs' : 'none';
}

/** A short code for the failure that is safe to show and to pass to the app: letters, digits, dot, dash, underscore. */
export function errorDetail(value: string | undefined): string | undefined {
  return value && /^[A-Za-z0-9._-]{1,40}$/.test(value) ? value : undefined;
}
