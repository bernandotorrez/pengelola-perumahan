/// Route prefixes a notification may open. Anything else is refused (docs-mobile/05 TM5).
const _knownPrefixes = <String>[
  '/tagihan',
  '/kuitansi',
  '/keluarga',
  '/info',
  '/kegiatan',
  '/lapor',
  '/tamu',
  '/aset',
  '/umkm',
  '/voting',
  '/cctv',
  '/kas',
  '/dokumen',
  '/darurat',
  '/notifikasi',
  '/akun',
  '/security',
  '/admin',
];

/// Returns [link] when it is a safe in-app path, otherwise null.
///
/// `data.link` comes from a push message. It must never open another site or app, so only plain
/// relative paths under a known route are accepted: no scheme, no `//host`, no backslashes,
/// no control characters, no `..` segments.
String? safeAppPath(String? link) {
  if (link == null) return null;
  final value = link.trim();
  if (value.isEmpty || value.length > 300) return null;
  if (!value.startsWith('/') || value.startsWith('//')) return null;
  if (value.contains('\\') || value.contains(RegExp(r'[\u0000-\u001F\u007F]'))) return null;
  final uri = Uri.tryParse(value);
  if (uri == null || uri.hasScheme || uri.hasAuthority) return null;
  // Check the raw text: Uri.parse already collapses `/a/../b` to `/b`, which would hide the
  // traversal while [value] (what the router receives) still contains it. Encoded dots and
  // slashes are refused too, since they decode into the same thing later.
  final rawPath = value.split(RegExp('[?#]')).first;
  if (rawPath.split('/').any((segment) => segment == '.' || segment == '..')) return null;
  if (RegExp('%(2e|2f|5c)', caseSensitive: false).hasMatch(rawPath)) return null;
  final path = uri.path;
  final known = _knownPrefixes.any(
    (prefix) => path == prefix || path.startsWith('$prefix/'),
  );
  return known ? value : null;
}

/// Stable 31-bit notification ID for a string. Dart's `String.hashCode` may differ between
/// isolates and runs, but the panic alarm is shown from a background isolate and cancelled from the
/// UI isolate, so both must derive the same ID. FNV-1a, 32 bit.
int stableNotificationId(String value) {
  var hash = 0x811C9DC5;
  for (final unit in value.codeUnits) {
    hash ^= unit;
    hash = (hash * 0x01000193) & 0xFFFFFFFF;
  }
  return hash & 0x7FFFFFFF;
}
