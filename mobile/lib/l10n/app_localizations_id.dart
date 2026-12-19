// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Indonesian (`id`).
class AppLocalizationsId extends AppLocalizations {
  AppLocalizationsId([String locale = 'id']) : super(locale);

  @override
  String get appName => 'SatuPagar';

  @override
  String get authSignIn => 'Masuk';

  @override
  String get authSignOut => 'Keluar';

  @override
  String get authEmail => 'Email';

  @override
  String get authPassword => 'Kata sandi';

  @override
  String get authForgotPassword => 'Lupa kata sandi';

  @override
  String get authEmailRequired => 'Isi email Anda.';

  @override
  String get authPasswordRequired => 'Isi kata sandi Anda.';

  @override
  String get authInvalidCredentials => 'Email atau kata sandi tidak cocok.';

  @override
  String get authSigningIn => 'Sedang masuk…';

  @override
  String get authUnauthorized => 'Sesi Anda berakhir. Silakan masuk lagi.';

  @override
  String get errorsForbidden => 'Anda tidak memiliki izin untuk melakukan tindakan ini.';

  @override
  String get errorsDuplicate => 'Data yang sama sudah tercatat.';

  @override
  String get errorsNetwork => 'Koneksi internet terganggu. Periksa jaringan Anda lalu coba lagi.';

  @override
  String get errorsUnknown => 'Terjadi kesalahan yang tidak terduga. Silakan coba lagi.';

  @override
  String get errorsNotFound => 'Data tidak ditemukan.';

  @override
  String get errorsRateLimited => 'Terlalu sering. Coba lagi beberapa menit lagi.';

  @override
  String get startupLoading => 'Menyiapkan aplikasi…';

  @override
  String get updateRequiredTitle => 'Perbarui aplikasi';

  @override
  String get updateRequiredBody =>
      'Versi aplikasi ini sudah terlalu lama. Perbarui SatuPagar agar tetap berjalan dengan benar.';

  @override
  String get updateRequiredAction => 'Buka Play Store';

  @override
  String get maintenanceTitle => 'Sedang pemeliharaan';

  @override
  String get estateInactiveTitle => 'Perumahan sedang dinonaktifkan';

  @override
  String get estateInactiveBody =>
      'Perumahan Anda sedang dinonaktifkan sementara. Hubungi pengurus untuk informasi lebih lanjut.';

  @override
  String get missingConfigTitle => 'Aplikasi belum dikonfigurasi';

  @override
  String get missingConfigBody =>
      'Alamat server belum diatur untuk versi ini. Jalankan dengan --dart-define-from-file=env/<flavor>.json.';

  @override
  String get homeTitle => 'Beranda';

  @override
  String homeGreeting(String name) {
    return 'Halo, $name';
  }

  @override
  String get homeNotificationSettings => 'Pengaturan notifikasi';

  @override
  String get notifSettingsTitle => 'Pengaturan notifikasi';

  @override
  String get notifPermissionTitle => 'Izin notifikasi';

  @override
  String get notifPermissionOn => 'Notifikasi diizinkan.';

  @override
  String get notifPermissionOff =>
      'Notifikasi belum diizinkan. Tagihan, tamu, dan alarm darurat tidak akan sampai ke HP ini.';

  @override
  String get notifPermissionRequest => 'Izinkan notifikasi';

  @override
  String get notifPushUnavailable => 'Notifikasi push belum dikonfigurasi di versi aplikasi ini.';

  @override
  String get notifTestTitle => 'Uji notifikasi dan getar';

  @override
  String get notifTestBody =>
      'Kirim satu notifikasi uji ke HP ini. HP seharusnya berbunyi dan bergetar sesuai kanalnya.';

  @override
  String get notifTestSending => 'Mengirim…';

  @override
  String get notifTestSent => 'Notifikasi uji dikirim. HP Anda seharusnya berbunyi dan bergetar.';

  @override
  String get notifTestNoDevice =>
      'Belum ada perangkat Android yang terdaftar untuk akun ini. Izinkan notifikasi lalu coba lagi.';

  @override
  String get notifTestNotConfigured => 'Layanan notifikasi uji belum dikonfigurasi di server.';

  @override
  String get notifTestProviderError => 'Layanan notifikasi sedang bermasalah. Coba lagi nanti.';

  @override
  String get notifChannelPanic => 'Darurat';

  @override
  String get notifChannelSecurity => 'Tamu & keamanan';

  @override
  String get notifChannelBilling => 'Tagihan & pembayaran';

  @override
  String get notifChannelGeneral => 'Info & kegiatan';

  @override
  String get navHome => 'Beranda';

  @override
  String get navBills => 'Tagihan';

  @override
  String get navMore => 'Lainnya';

  @override
  String get commonRetry => 'Coba lagi';

  @override
  String get commonLoadMore => 'Muat lebih banyak';

  @override
  String get commonLoading => 'Memuat…';

  @override
  String get moreTitle => 'Lainnya';

  @override
  String get billsTitle => 'Tagihan';

  @override
  String get billsLoadError => 'Tagihan gagal dimuat.';

  @override
  String get billsNoUnit =>
      'Akun Anda belum terhubung ke rumah yang terverifikasi, jadi belum ada tagihan untuk ditampilkan.';

  @override
  String get billsEmpty => 'Belum ada tagihan.';

  @override
  String get billsUnitLabel => 'Rumah';

  @override
  String get billsOutstanding => 'Belum dibayar';

  @override
  String billsOutstandingCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count tagihan',
      zero: 'Tidak ada tagihan',
    );
    return '$_temp0';
  }

  @override
  String get billsPending => 'Menunggu verifikasi';

  @override
  String get billsCredit => 'Saldo deposit';

  @override
  String get billsAllPaid => 'Semua tagihan sudah lunas.';

  @override
  String billIplTitle(String period) {
    return 'IPL $period';
  }

  @override
  String get billAdvanceTag => 'Dibayar di muka';

  @override
  String billDueOn(String date) {
    return 'Jatuh tempo $date';
  }

  @override
  String billPaidSoFar(String paid, String total) {
    return 'Sudah dibayar $paid dari $total';
  }

  @override
  String get billTypeLevy => 'Iuran';

  @override
  String get billTypeAssetRental => 'Sewa aset';

  @override
  String get billStatusUnpaid => 'Belum bayar';

  @override
  String get billStatusPendingVerification => 'Menunggu verifikasi';

  @override
  String get billStatusWaiverPending => 'Menunggu persetujuan pembebasan';

  @override
  String get billStatusPaid => 'Lunas';

  @override
  String get billStatusWaived => 'Dibebaskan';

  @override
  String get billStatusCancelled => 'Dibatalkan';

  @override
  String get billStatusInstallment => 'Dicicil';

  @override
  String get homeBillsTitle => 'Tagihan rumah';

  @override
  String get homeNextBill => 'Tagihan berikutnya';

  @override
  String get homeSeeBills => 'Lihat semua tagihan';

  @override
  String get homeNoUnit => 'Akun Anda belum terhubung ke rumah yang terverifikasi.';
}
