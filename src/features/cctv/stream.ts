export type StreamMode = 'embed' | 'gateway' | 'hls';
export type GatewayKind = 'go2rtc' | 'mediamtx';

/**
 * The address of a camera's live page, kept in parts and always read as https. Two ways to get one:
 *  - embed:   host, port and path of a page that is made to be framed;
 *  - gateway: host and port of a stream gateway (go2rtc or MediaMTX) plus the name of the stream on it;
 *  - hls:     host, port and path of a direct HLS stream (.m3u8), played by the app's own player page (player.html).
 */
export interface StreamAddress {
  stream_mode: string | null;
  stream_host: string | null;
  stream_port: number | null;
  stream_path: string | null;
  stream_gateway: string | null;
  stream_name: string | null;
}

// Same rules as the checks on cctv_cameras (migration 20270107010100).
const HOST = /^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/i;
const PATH = /^\/[^\s\\#@]*$/;
const NAME = /^[A-Za-z0-9._-]{1,100}$/;
export const STREAM_PATH_MAX = 300;
export const GATEWAY_KINDS: GatewayKind[] = ['go2rtc', 'mediamtx'];

const NONE: StreamAddress = {
  stream_mode: null, stream_host: null, stream_port: null, stream_path: null, stream_gateway: null, stream_name: null,
};

const HLS_PATH = /^\/[^?#]*\.m3u8$/i;

/**
 * How the address is really shown. A frame pointed at a .m3u8 playlist only tries to download it, so an address
 * saved as an embedded page that is in fact an HLS playlist is played as HLS.
 */
export function effectiveStreamMode(address: StreamAddress): string | null {
  if (address.stream_mode === 'embed' && address.stream_path && HLS_PATH.test(address.stream_path)) return 'hls';
  return address.stream_mode;
}

/** The address the camera itself is read from (what an admin typed), for showing back to them. */
export function streamSourceUrl(address: StreamAddress): string | null {
  const host = address.stream_host?.trim();
  if (!host) return null;
  const port = address.stream_port && address.stream_port !== 443 ? `:${address.stream_port}` : '';
  const base = `https://${host}${port}`;
  const mode = effectiveStreamMode(address);
  if (mode === 'embed') return `${base}${address.stream_path || '/'}`;
  if (mode === 'hls') return address.stream_path && HLS_PATH.test(address.stream_path) ? `${base}${address.stream_path}` : null;
  if (address.stream_mode === 'gateway' && address.stream_name) {
    const name = encodeURIComponent(address.stream_name);
    if (address.stream_gateway === 'go2rtc') return `${base}/stream.html?src=${name}`;
    if (address.stream_gateway === 'mediamtx') return `${base}/${name}/`;
  }
  return null;
}

/** What the frame opens: the source itself, except for HLS, which goes through the app's own player page. */
export function streamUrl(address: StreamAddress): string | null {
  const source = streamSourceUrl(address);
  if (!source) return null;
  return effectiveStreamMode(address) === 'hls' ? `/player.html?src=${encodeURIComponent(source)}` : source;
}

/**
 * Sandbox for the frame. Pages from other sites get their own origin; the HLS player is served from the app's origin,
 * so it is kept in an opaque origin and cannot read the app's session or storage.
 */
export function streamFrameSandbox(mode: string | null): string {
  return mode === 'hls' ? 'allow-scripts' : 'allow-scripts allow-same-origin allow-popups';
}

/** An address only the perumahan's own network can reach: residents outside it will see nothing. */
export function isLocalNetworkHost(host: string): boolean {
  const value = host.trim().toLowerCase();
  if (value === 'localhost' || value.endsWith('.local')) return true;
  const parts = value.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = parts as [number, number, number, number];
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

export type StreamField = 'stream_mode' | 'stream_host' | 'stream_port' | 'stream_path' | 'stream_gateway' | 'stream_name';
export type StreamError =
  | 'mode' | 'https_only' | 'host' | 'host_required' | 'port' | 'path' | 'hls_path' | 'gateway' | 'name' | 'name_required';
export type StreamParse =
  | { ok: true; value: StreamAddress }
  | { ok: false; errors: Partial<Record<StreamField, StreamError>> };

/**
 * Reads the form fields for the chosen mode; fields that belong to the other mode are dropped. For embed, a whole
 * https address pasted into the host field is split into its parts.
 */
export function parseStreamInput(input: {
  mode: string; host: string; port: string; path: string; gateway: string; name: string;
}): StreamParse {
  if (!input.mode) return { ok: true, value: NONE };
  if (input.mode !== 'embed' && input.mode !== 'gateway' && input.mode !== 'hls') {
    return { ok: false, errors: { stream_mode: 'mode' } };
  }
  const mode: StreamMode = input.mode;

  let host = input.host.trim();
  let port = input.port.trim();
  let path = mode === 'gateway' ? '' : input.path.trim();

  if (/^http:\/\//i.test(host)) return { ok: false, errors: { stream_host: 'https_only' } };
  if (/^https:\/\//i.test(host)) {
    let url: URL;
    try {
      url = new URL(host);
    } catch {
      return { ok: false, errors: { stream_host: 'host' } };
    }
    if (url.username || url.password) return { ok: false, errors: { stream_host: 'host' } };
    host = url.hostname;
    if (url.port && !port) port = url.port;
    if (mode !== 'gateway') {
      const rest = `${url.pathname === '/' && !url.search ? '' : url.pathname}${url.search}`;
      if (rest && !path) path = rest;
    }
  }
  if (!host) return { ok: false, errors: { stream_host: 'host_required' } };

  const errors: Partial<Record<StreamField, StreamError>> = {};
  if (!HOST.test(host)) errors.stream_host = 'host';
  let portNumber: number | null = null;
  if (port) {
    portNumber = /^\d{1,5}$/.test(port) ? Number(port) : Number.NaN;
    if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) errors.stream_port = 'port';
  }

  if (mode === 'embed' || mode === 'hls') {
    // A playlist is not a page to frame: saved as an embed it would only be downloaded. It is kept as HLS.
    const isPlaylist = /\.m3u8(?:[?#]|$)/i.test(path);
    const kind: StreamMode = mode === 'embed' && isPlaylist ? 'hls' : mode;
    if (path && (!PATH.test(path) || path.length > STREAM_PATH_MAX)) errors.stream_path = 'path';
    else if (kind === 'hls' && !HLS_PATH.test(path)) errors.stream_path = 'hls_path';
    if (Object.keys(errors).length > 0) return { ok: false, errors };
    return {
      ok: true,
      value: { ...NONE, stream_mode: kind, stream_host: host, stream_port: portNumber, stream_path: path || null },
    };
  }

  const gateway = input.gateway.trim();
  const name = input.name.trim();
  if (!GATEWAY_KINDS.includes(gateway as GatewayKind)) errors.stream_gateway = 'gateway';
  if (!name) errors.stream_name = 'name_required';
  else if (!NAME.test(name)) errors.stream_name = 'name';
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { ...NONE, stream_mode: 'gateway', stream_host: host, stream_port: portNumber, stream_gateway: gateway, stream_name: name },
  };
}
