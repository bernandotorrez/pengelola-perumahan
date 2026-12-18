// Pure helpers for the resident activation link (T1.33, D63).
//
// The token travels in the URL *fragment*: browsers never send a fragment to a server, so it stays out of access
// logs, CDN logs and the Referer header, and a link-preview crawler that only issues GET cannot consume it.

export const ACTIVATION_PATH = '/aktivasi';
const FRAGMENT_KEY = 't';
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function buildActivationLink(origin: string, token: string): string {
  return `${new URL(ACTIVATION_PATH, origin).href}#${FRAGMENT_KEY}=${token}`;
}

/** Reads the token out of `location.hash`; null when the hash does not carry a well-formed token. */
export function readActivationToken(hash: string): string | null {
  const value = new URLSearchParams(hash.replace(/^#/, '')).get(FRAGMENT_KEY);
  return value && TOKEN.test(value) ? value : null;
}

/** `https://wa.me/<62…>?text=<message>`; the number must already be normalised to the 62… form. */
export function buildWhatsAppUrl(phone62: string, message: string): string {
  const url = new URL(`https://wa.me/${phone62}`);
  url.searchParams.set('text', message);
  return url.href;
}
