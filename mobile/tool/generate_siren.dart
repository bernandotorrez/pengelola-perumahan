// Writes android/app/src/main/res/raw/siren.wav: a two-second rising and falling wail.
//
//   dart run tool/generate_siren.dart
//
// The panic notification channel (`panic_v1`) points at this sound. Android freezes a channel's
// sound when the channel is first created on a phone, so replacing this file later means adding
// a new channel ID (`panic_v2`), see docs-mobile/09-push-notifikasi-dan-getar.md section 1.
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';

const sampleRate = 22050;
const seconds = 2.0;
const lowHz = 600.0;
const highHz = 1200.0;

void main() {
  final count = (sampleRate * seconds).round();
  final pcm = ByteData(count * 2);
  var phase = 0.0;
  for (var i = 0; i < count; i++) {
    final t = i / sampleRate;
    // Triangle wave sweeps the pitch up for one second, then back down.
    final sweep = 1 - (2 * ((t % seconds) / seconds) - 1).abs();
    final hz = lowHz + (highHz - lowHz) * sweep;
    phase += 2 * math.pi * hz / sampleRate;
    // Short fade at both ends so the loop point does not click.
    final edge = math.min(
      1.0,
      math.min(i, count - 1 - i) / (sampleRate * 0.01),
    );
    pcm.setInt16(
      i * 2,
      (math.sin(phase) * 0.8 * edge * 32767).round(),
      Endian.little,
    );
  }

  final header = ByteData(44);
  void ascii(int offset, String text) {
    for (var i = 0; i < text.length; i++) {
      header.setUint8(offset + i, text.codeUnitAt(i));
    }
  }

  ascii(0, 'RIFF');
  header.setUint32(4, 36 + pcm.lengthInBytes, Endian.little);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  header.setUint32(16, 16, Endian.little); // PCM chunk size
  header.setUint16(20, 1, Endian.little); // PCM
  header.setUint16(22, 1, Endian.little); // mono
  header.setUint32(24, sampleRate, Endian.little);
  header.setUint32(28, sampleRate * 2, Endian.little); // byte rate
  header.setUint16(32, 2, Endian.little); // block align
  header.setUint16(34, 16, Endian.little); // bits per sample
  ascii(36, 'data');
  header.setUint32(40, pcm.lengthInBytes, Endian.little);

  final out = File('android/app/src/main/res/raw/siren.wav');
  out.createSync(recursive: true);
  out.writeAsBytesSync([
    ...header.buffer.asUint8List(),
    ...pcm.buffer.asUint8List(),
  ]);
  stdout.writeln('Wrote ${out.path} (${out.lengthSync()} bytes)');
}
