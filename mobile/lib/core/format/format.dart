import 'package:intl/intl.dart';

/// Formatting rules from docs/02-arsitektur.md section 6.4. Money is always an `int` of rupiah.
final _rupiah = NumberFormat.currency(
  locale: 'id_ID',
  symbol: 'Rp ',
  decimalDigits: 0,
);

/// `formatRupiah(150000)` is `Rp 150.000`.
String formatRupiah(int amount) => _rupiah.format(amount);

/// Indonesian zones have no daylight saving, so fixed offsets are exact and no tz database is needed.
const _offsets = <String, Duration>{
  'Asia/Jakarta': Duration(hours: 7),
  'Asia/Makassar': Duration(hours: 8),
  'Asia/Jayapura': Duration(hours: 9),
};

/// Converts a UTC instant (every `timestamptz` from the server) to the estate's wall-clock time.
DateTime toEstateTime(DateTime instant, {String timezone = 'Asia/Jakarta'}) {
  final offset = _offsets[timezone] ?? _offsets['Asia/Jakarta']!;
  return instant.toUtc().add(offset);
}

/// `10 Des 2026`. Needs `initializeDateFormatting('id_ID')` at start-up.
String formatDate(DateTime instant, {String timezone = 'Asia/Jakarta'}) => DateFormat(
  'd MMM yyyy',
  'id_ID',
).format(toEstateTime(instant, timezone: timezone));

/// `10 Des 2026, 14.05`.
String formatDateTime(DateTime instant, {String timezone = 'Asia/Jakarta'}) => DateFormat(
  'd MMM yyyy, HH.mm',
  'id_ID',
).format(toEstateTime(instant, timezone: timezone));

/// `Desember 2026`. For a billing period or any date-only value: the calendar month is shown as
/// stored, never shifted by a time zone.
String formatPeriod(DateTime period) => DateFormat('MMMM yyyy', 'id_ID').format(period);

/// A date-only value such as a due date: `10 Des 2026`, never shifted by a time zone.
String formatDateOnly(DateTime date) => DateFormat('d MMM yyyy', 'id_ID').format(date);

/// How a screen reader should say an amount: `150.000 rupiah`. `Rp` is read letter by letter otherwise.
String spokenRupiah(int amount) => '${NumberFormat.decimalPattern('id_ID').format(amount)} rupiah';
