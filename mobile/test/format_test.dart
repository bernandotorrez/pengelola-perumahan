import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:satupagar/core/format/format.dart';

void main() {
  setUpAll(() => initializeDateFormatting('id_ID'));

  test('formats rupiah with dots and no decimals', () {
    expect(formatRupiah(150000), 'Rp 150.000');
    expect(formatRupiah(0), 'Rp 0');
    expect(formatRupiah(1250000), 'Rp 1.250.000');
  });

  test('converts a UTC instant to the estate wall clock', () {
    final instant = DateTime.utc(2026, 12, 10, 7, 5);
    expect(toEstateTime(instant).hour, 14);
    expect(toEstateTime(instant, timezone: 'Asia/Makassar').hour, 15);
    expect(toEstateTime(instant, timezone: 'Asia/Jayapura').hour, 16);
    expect(toEstateTime(instant, timezone: 'Mars/Olympus').hour, 14);
  });

  test('formats dates in Indonesian', () {
    final instant = DateTime.utc(2026, 12, 10, 7, 5);
    expect(formatDate(instant), '10 Des 2026');
    expect(formatDateTime(instant), '10 Des 2026, 14.05');
  });

  test('a late-evening UTC instant lands on the next day in Jakarta', () {
    expect(formatDate(DateTime.utc(2026, 12, 31, 18)), '1 Jan 2027');
  });
}
