import 'dart:convert';

/// Claims the custom access token hook puts in the JWT (docs/05-security.md section 3.1).
/// Used only to choose screens and menus; RLS and RPCs remain the real gatekeepers.
class SessionClaims {
  const SessionClaims({
    required this.estateId,
    required this.roles,
    required this.assuranceLevel,
    required this.estateInactive,
  });

  /// Claims for a token that cannot be read: no roles, no estate.
  static const empty = SessionClaims(
    estateId: null,
    roles: [],
    assuranceLevel: 'aal1',
    estateInactive: false,
  );

  /// Reads the payload of [jwt] without verifying it. The server verifies every request; the
  /// app only needs to know what to show.
  factory SessionClaims.fromJwt(String jwt) {
    final parts = jwt.split('.');
    if (parts.length != 3) return empty;
    try {
      final payload = jsonDecode(
        utf8.decode(base64Url.decode(base64Url.normalize(parts[1]))),
      );
      if (payload is! Map<String, dynamic>) return empty;
      final roles = payload['roles'];
      return SessionClaims(
        estateId: payload['estate_id'] as String?,
        roles: roles is List ? roles.whereType<String>().toList() : const [],
        assuranceLevel: payload['aal'] as String? ?? 'aal1',
        estateInactive: payload['estate_inactive'] == true,
      );
    } on FormatException {
      return empty;
    }
  }

  final String? estateId;
  final List<String> roles;

  /// `aal1` (password) or `aal2` (password and MFA).
  final String assuranceLevel;
  final bool estateInactive;

  /// Roles that need MFA before any management screen (docs/05 section 2).
  static const _mfaRoles = {
    'super_admin',
    'ketua_rw',
    'ketua_rt',
    'bendahara',
    'sekretaris',
    'koordinator_security',
  };

  bool get isSecurity => roles.contains('security') || roles.contains('koordinator_security');
  bool get isManagement => roles.any(_mfaRoles.contains);
  bool get hasMfa => assuranceLevel == 'aal2';
}
