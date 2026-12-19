import 'package:flutter_test/flutter_test.dart';
import 'package:satupagar/core/notifications/notification_links.dart';

void main() {
  group('safeAppPath', () {
    test('accepts known in-app paths', () {
      expect(safeAppPath('/tagihan'), '/tagihan');
      expect(
        safeAppPath('/tamu/123e4567-e89b-12d3-a456-426614174000'),
        '/tamu/123e4567-e89b-12d3-a456-426614174000',
      );
      expect(safeAppPath('/security/panic/abc'), '/security/panic/abc');
      expect(safeAppPath(' /info/5 '), '/info/5');
      expect(safeAppPath('/tagihan?bulan=2026-12'), '/tagihan?bulan=2026-12');
    });

    test('refuses anything that could leave the app', () {
      for (final bad in [
        null,
        '',
        'tagihan',
        'https://evil.example/tagihan',
        '//evil.example/tagihan',
        'javascript:alert(1)',
        'intent://scan/#Intent;scheme=zxing;end',
        r'/tagihan\..\admin',
        '/tagihan/../admin/audit',
        '/tagihan/./x',
        '/tagihan/%2e%2e/admin/audit',
        '/tagihan%2f..%2fadmin',
        '/tagihan/%5c..',
        '/tagihan\n/x',
        '/unknown',
        '/tagihanx',
        '/${'a' * 400}',
      ]) {
        expect(safeAppPath(bad), isNull, reason: '$bad');
      }
    });
  });

  group('stableNotificationId', () {
    test('is deterministic and positive 31-bit', () {
      expect(
        stableNotificationId('panic:abc'),
        stableNotificationId('panic:abc'),
      );
      expect(
        stableNotificationId('panic:abc'),
        isNot(stableNotificationId('panic:abd')),
      );
      for (final value in ['', 'a', 'panic:123e4567', 'x' * 500]) {
        final id = stableNotificationId(value);
        expect(id, inInclusiveRange(0, 0x7FFFFFFF));
      }
    });

    test('keeps a known value so the ID never changes between releases', () {
      // FNV-1a 32-bit of "a" is 0xE40C292C; the top bit is cleared.
      expect(stableNotificationId('a'), 0xE40C292C & 0x7FFFFFFF);
    });
  });
}
