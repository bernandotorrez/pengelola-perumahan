/**
 * The stream address the player was asked to play, read from "?src=". Only a plain https address to a .m3u8
 * playlist is accepted: no credentials, no query string, nothing else, so the page cannot be pointed at anything
 * but a video stream.
 */
export function parsePlayerSource(search: string): string | null {
  const raw = new URLSearchParams(search).get('src');
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
  if (!/\.m3u8$/i.test(url.pathname)) return null;
  return url.href;
}
