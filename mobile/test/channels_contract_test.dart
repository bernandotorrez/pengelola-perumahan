import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:satupagar/core/notifications/channels.dart';

/// The Worker (`workers/edge/src/channels.ts`) and the app must agree on channel IDs and
/// vibration patterns. Android freezes a channel on the phone, so drift means the wrong buzz,
/// or none. This reads the TypeScript source and compares.
void main() {
  final source = File('../workers/edge/src/channels.ts').readAsStringSync();
  final block = RegExp(
    r"id:\s*'(\w+)',[\s\S]*?vibrationPattern:\s*\[([^\]]*)\]",
  );
  final worker = {
    for (final match in block.allMatches(source))
      match.group(1)!: match
          .group(2)!
          .split(',')
          .map((part) => part.trim())
          .where((part) => part.isNotEmpty)
          .map(int.parse)
          .toList(),
  };

  test('the worker source was parsed', () {
    expect(
      worker.keys,
      containsAll(['panic_v1', 'security_v1', 'billing_v1', 'general_v1']),
    );
  });

  test('app and worker define the same channels', () {
    expect(SpChannels.all.map((c) => c.id).toSet(), worker.keys.toSet());
  });

  test('vibration patterns match the worker', () {
    for (final channel in SpChannels.all) {
      expect(
        channel.vibrationPattern?.toList(),
        worker[channel.id],
        reason: channel.id,
      );
    }
  });

  test('channel version matches the worker', () {
    expect(
      RegExp(r'CHANNELS_VERSION\s*=\s*(\d+)').firstMatch(source)?.group(1),
      '${SpChannels.version}',
    );
  });

  test('every channel vibrates and is loud enough to vibrate', () {
    for (final channel in SpChannels.all) {
      expect(channel.enableVibration, isTrue, reason: channel.id);
      expect(channel.vibrationPattern!.length % 2, 0, reason: channel.id);
      expect(
        channel.importance.value,
        greaterThanOrEqualTo(3),
        reason: channel.id,
      );
    }
  });

  test('unknown channel ids fall back to general', () {
    expect(SpChannels.byId('nope').id, 'general_v1');
    expect(SpChannels.byId(null).id, 'general_v1');
    expect(SpChannels.byId('panic_v1').id, 'panic_v1');
  });

  test('test keys map to the worker keys', () {
    expect(SpChannels.all.map(SpChannels.keyOf), [
      'panic',
      'security',
      'billing',
      'general',
    ]);
  });
}
