import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:satupagar/core/supabase/session_claims.dart';

String jwt(Map<String, Object?> payload) {
  String part(Object value) => base64Url.encode(utf8.encode(jsonEncode(value))).replaceAll('=', '');
  return '${part({'alg': 'none'})}.${part(payload)}.signature';
}

void main() {
  test('reads the claims the access token hook adds', () {
    final claims = SessionClaims.fromJwt(
      jwt({
        'estate_id': 'e1',
        'roles': ['warga', 'bendahara'],
        'aal': 'aal2',
      }),
    );
    expect(claims.estateId, 'e1');
    expect(claims.roles, ['warga', 'bendahara']);
    expect(claims.hasMfa, isTrue);
    expect(claims.isManagement, isTrue);
    expect(claims.isSecurity, isFalse);
    expect(claims.estateInactive, isFalse);
  });

  test('detects security accounts and inactive estates', () {
    final claims = SessionClaims.fromJwt(
      jwt({
        'roles': ['security'],
        'estate_inactive': true,
      }),
    );
    expect(claims.isSecurity, isTrue);
    expect(claims.isManagement, isFalse);
    expect(claims.estateInactive, isTrue);
    expect(
      SessionClaims.fromJwt(
        jwt({
          'roles': ['koordinator_security'],
        }),
      ).isSecurity,
      isTrue,
    );
  });

  test('a plain resident is neither management nor security', () {
    final claims = SessionClaims.fromJwt(
      jwt({
        'roles': ['warga'],
      }),
    );
    expect(claims.isManagement, isFalse);
    expect(claims.isSecurity, isFalse);
    expect(claims.hasMfa, isFalse);
  });

  test('unreadable tokens give empty claims instead of throwing', () {
    for (final bad in [
      '',
      'abc',
      'a.b',
      'a.@@@.c',
      '${base64Url.encode([1, 2, 3])}.${base64Url.encode([4])}.x',
    ]) {
      final claims = SessionClaims.fromJwt(bad);
      expect(claims.roles, isEmpty, reason: bad);
      expect(claims.estateId, isNull, reason: bad);
    }
  });
}
