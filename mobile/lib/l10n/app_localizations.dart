import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart' as intl;

import 'app_localizations_id.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale) : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations)!;
  }

  static const LocalizationsDelegate<AppLocalizations> delegate = _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegate, GlobalCupertinoLocalizations.delegate,
  /// and GlobalWidgetsLocalizations.delegate.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[Locale('id')];

  /// No description provided for @appName.
  ///
  /// In id, this message translates to:
  /// **'SatuPagar'**
  String get appName;

  /// No description provided for @authSignIn.
  ///
  /// In id, this message translates to:
  /// **'Masuk'**
  String get authSignIn;

  /// No description provided for @authSignOut.
  ///
  /// In id, this message translates to:
  /// **'Keluar'**
  String get authSignOut;

  /// No description provided for @authEmail.
  ///
  /// In id, this message translates to:
  /// **'Email'**
  String get authEmail;

  /// No description provided for @authPassword.
  ///
  /// In id, this message translates to:
  /// **'Kata sandi'**
  String get authPassword;

  /// No description provided for @authForgotPassword.
  ///
  /// In id, this message translates to:
  /// **'Lupa kata sandi'**
  String get authForgotPassword;

  /// No description provided for @authEmailRequired.
  ///
  /// In id, this message translates to:
  /// **'Isi email Anda.'**
  String get authEmailRequired;

  /// No description provided for @authPasswordRequired.
  ///
  /// In id, this message translates to:
  /// **'Isi kata sandi Anda.'**
  String get authPasswordRequired;

  /// No description provided for @authInvalidCredentials.
  ///
  /// In id, this message translates to:
  /// **'Email atau kata sandi tidak cocok.'**
  String get authInvalidCredentials;

  /// No description provided for @authSigningIn.
  ///
  /// In id, this message translates to:
  /// **'Sedang masuk…'**
  String get authSigningIn;

  /// No description provided for @authUnauthorized.
  ///
  /// In id, this message translates to:
  /// **'Sesi Anda berakhir. Silakan masuk lagi.'**
  String get authUnauthorized;

  /// No description provided for @errorsForbidden.
  ///
  /// In id, this message translates to:
  /// **'Anda tidak memiliki izin untuk melakukan tindakan ini.'**
  String get errorsForbidden;

  /// No description provided for @errorsDuplicate.
  ///
  /// In id, this message translates to:
  /// **'Data yang sama sudah tercatat.'**
  String get errorsDuplicate;

  /// No description provided for @errorsNetwork.
  ///
  /// In id, this message translates to:
  /// **'Koneksi internet terganggu. Periksa jaringan Anda lalu coba lagi.'**
  String get errorsNetwork;

  /// No description provided for @errorsUnknown.
  ///
  /// In id, this message translates to:
  /// **'Terjadi kesalahan yang tidak terduga. Silakan coba lagi.'**
  String get errorsUnknown;

  /// No description provided for @errorsNotFound.
  ///
  /// In id, this message translates to:
  /// **'Data tidak ditemukan.'**
  String get errorsNotFound;

  /// No description provided for @errorsRateLimited.
  ///
  /// In id, this message translates to:
  /// **'Terlalu sering. Coba lagi beberapa menit lagi.'**
  String get errorsRateLimited;

  /// No description provided for @startupLoading.
  ///
  /// In id, this message translates to:
  /// **'Menyiapkan aplikasi…'**
  String get startupLoading;

  /// No description provided for @updateRequiredTitle.
  ///
  /// In id, this message translates to:
  /// **'Perbarui aplikasi'**
  String get updateRequiredTitle;

  /// No description provided for @updateRequiredBody.
  ///
  /// In id, this message translates to:
  /// **'Versi aplikasi ini sudah terlalu lama. Perbarui SatuPagar agar tetap berjalan dengan benar.'**
  String get updateRequiredBody;

  /// No description provided for @updateRequiredAction.
  ///
  /// In id, this message translates to:
  /// **'Buka Play Store'**
  String get updateRequiredAction;

  /// No description provided for @maintenanceTitle.
  ///
  /// In id, this message translates to:
  /// **'Sedang pemeliharaan'**
  String get maintenanceTitle;

  /// No description provided for @estateInactiveTitle.
  ///
  /// In id, this message translates to:
  /// **'Perumahan sedang dinonaktifkan'**
  String get estateInactiveTitle;

  /// No description provided for @estateInactiveBody.
  ///
  /// In id, this message translates to:
  /// **'Perumahan Anda sedang dinonaktifkan sementara. Hubungi pengurus untuk informasi lebih lanjut.'**
  String get estateInactiveBody;

  /// No description provided for @missingConfigTitle.
  ///
  /// In id, this message translates to:
  /// **'Aplikasi belum dikonfigurasi'**
  String get missingConfigTitle;

  /// No description provided for @missingConfigBody.
  ///
  /// In id, this message translates to:
  /// **'Alamat server belum diatur untuk versi ini. Jalankan dengan --dart-define-from-file=env/<flavor>.json.'**
  String get missingConfigBody;

  /// No description provided for @homeTitle.
  ///
  /// In id, this message translates to:
  /// **'Beranda'**
  String get homeTitle;

  /// No description provided for @homeGreeting.
  ///
  /// In id, this message translates to:
  /// **'Halo, {name}'**
  String homeGreeting(String name);

  /// No description provided for @homeNotificationSettings.
  ///
  /// In id, this message translates to:
  /// **'Pengaturan notifikasi'**
  String get homeNotificationSettings;

  /// No description provided for @notifSettingsTitle.
  ///
  /// In id, this message translates to:
  /// **'Pengaturan notifikasi'**
  String get notifSettingsTitle;

  /// No description provided for @notifPermissionTitle.
  ///
  /// In id, this message translates to:
  /// **'Izin notifikasi'**
  String get notifPermissionTitle;

  /// No description provided for @notifPermissionOn.
  ///
  /// In id, this message translates to:
  /// **'Notifikasi diizinkan.'**
  String get notifPermissionOn;

  /// No description provided for @notifPermissionOff.
  ///
  /// In id, this message translates to:
  /// **'Notifikasi belum diizinkan. Tagihan, tamu, dan alarm darurat tidak akan sampai ke HP ini.'**
  String get notifPermissionOff;

  /// No description provided for @notifPermissionRequest.
  ///
  /// In id, this message translates to:
  /// **'Izinkan notifikasi'**
  String get notifPermissionRequest;

  /// No description provided for @notifPushUnavailable.
  ///
  /// In id, this message translates to:
  /// **'Notifikasi push belum dikonfigurasi di versi aplikasi ini.'**
  String get notifPushUnavailable;

  /// No description provided for @notifTestTitle.
  ///
  /// In id, this message translates to:
  /// **'Uji notifikasi dan getar'**
  String get notifTestTitle;

  /// No description provided for @notifTestBody.
  ///
  /// In id, this message translates to:
  /// **'Kirim satu notifikasi uji ke HP ini. HP seharusnya berbunyi dan bergetar sesuai kanalnya.'**
  String get notifTestBody;

  /// No description provided for @notifTestSending.
  ///
  /// In id, this message translates to:
  /// **'Mengirim…'**
  String get notifTestSending;

  /// No description provided for @notifTestSent.
  ///
  /// In id, this message translates to:
  /// **'Notifikasi uji dikirim. HP Anda seharusnya berbunyi dan bergetar.'**
  String get notifTestSent;

  /// No description provided for @notifTestNoDevice.
  ///
  /// In id, this message translates to:
  /// **'Belum ada perangkat Android yang terdaftar untuk akun ini. Izinkan notifikasi lalu coba lagi.'**
  String get notifTestNoDevice;

  /// No description provided for @notifTestNotConfigured.
  ///
  /// In id, this message translates to:
  /// **'Layanan notifikasi uji belum dikonfigurasi di server.'**
  String get notifTestNotConfigured;

  /// No description provided for @notifTestProviderError.
  ///
  /// In id, this message translates to:
  /// **'Layanan notifikasi sedang bermasalah. Coba lagi nanti.'**
  String get notifTestProviderError;

  /// No description provided for @notifChannelPanic.
  ///
  /// In id, this message translates to:
  /// **'Darurat'**
  String get notifChannelPanic;

  /// No description provided for @notifChannelSecurity.
  ///
  /// In id, this message translates to:
  /// **'Tamu & keamanan'**
  String get notifChannelSecurity;

  /// No description provided for @notifChannelBilling.
  ///
  /// In id, this message translates to:
  /// **'Tagihan & pembayaran'**
  String get notifChannelBilling;

  /// No description provided for @notifChannelGeneral.
  ///
  /// In id, this message translates to:
  /// **'Info & kegiatan'**
  String get notifChannelGeneral;

  /// No description provided for @navHome.
  ///
  /// In id, this message translates to:
  /// **'Beranda'**
  String get navHome;

  /// No description provided for @navBills.
  ///
  /// In id, this message translates to:
  /// **'Tagihan'**
  String get navBills;

  /// No description provided for @navMore.
  ///
  /// In id, this message translates to:
  /// **'Lainnya'**
  String get navMore;

  /// No description provided for @commonRetry.
  ///
  /// In id, this message translates to:
  /// **'Coba lagi'**
  String get commonRetry;

  /// No description provided for @commonLoadMore.
  ///
  /// In id, this message translates to:
  /// **'Muat lebih banyak'**
  String get commonLoadMore;

  /// No description provided for @commonLoading.
  ///
  /// In id, this message translates to:
  /// **'Memuat…'**
  String get commonLoading;

  /// No description provided for @moreTitle.
  ///
  /// In id, this message translates to:
  /// **'Lainnya'**
  String get moreTitle;

  /// No description provided for @billsTitle.
  ///
  /// In id, this message translates to:
  /// **'Tagihan'**
  String get billsTitle;

  /// No description provided for @billsLoadError.
  ///
  /// In id, this message translates to:
  /// **'Tagihan gagal dimuat.'**
  String get billsLoadError;

  /// No description provided for @billsNoUnit.
  ///
  /// In id, this message translates to:
  /// **'Akun Anda belum terhubung ke rumah yang terverifikasi, jadi belum ada tagihan untuk ditampilkan.'**
  String get billsNoUnit;

  /// No description provided for @billsEmpty.
  ///
  /// In id, this message translates to:
  /// **'Belum ada tagihan.'**
  String get billsEmpty;

  /// No description provided for @billsUnitLabel.
  ///
  /// In id, this message translates to:
  /// **'Rumah'**
  String get billsUnitLabel;

  /// No description provided for @billsOutstanding.
  ///
  /// In id, this message translates to:
  /// **'Belum dibayar'**
  String get billsOutstanding;

  /// No description provided for @billsOutstandingCount.
  ///
  /// In id, this message translates to:
  /// **'{count, plural, =0{Tidak ada tagihan} other{{count} tagihan}}'**
  String billsOutstandingCount(int count);

  /// No description provided for @billsPending.
  ///
  /// In id, this message translates to:
  /// **'Menunggu verifikasi'**
  String get billsPending;

  /// No description provided for @billsCredit.
  ///
  /// In id, this message translates to:
  /// **'Saldo deposit'**
  String get billsCredit;

  /// No description provided for @billsAllPaid.
  ///
  /// In id, this message translates to:
  /// **'Semua tagihan sudah lunas.'**
  String get billsAllPaid;

  /// No description provided for @billIplTitle.
  ///
  /// In id, this message translates to:
  /// **'IPL {period}'**
  String billIplTitle(String period);

  /// No description provided for @billAdvanceTag.
  ///
  /// In id, this message translates to:
  /// **'Dibayar di muka'**
  String get billAdvanceTag;

  /// No description provided for @billDueOn.
  ///
  /// In id, this message translates to:
  /// **'Jatuh tempo {date}'**
  String billDueOn(String date);

  /// No description provided for @billPaidSoFar.
  ///
  /// In id, this message translates to:
  /// **'Sudah dibayar {paid} dari {total}'**
  String billPaidSoFar(String paid, String total);

  /// No description provided for @billTypeLevy.
  ///
  /// In id, this message translates to:
  /// **'Iuran'**
  String get billTypeLevy;

  /// No description provided for @billTypeAssetRental.
  ///
  /// In id, this message translates to:
  /// **'Sewa aset'**
  String get billTypeAssetRental;

  /// No description provided for @billStatusUnpaid.
  ///
  /// In id, this message translates to:
  /// **'Belum bayar'**
  String get billStatusUnpaid;

  /// No description provided for @billStatusPendingVerification.
  ///
  /// In id, this message translates to:
  /// **'Menunggu verifikasi'**
  String get billStatusPendingVerification;

  /// No description provided for @billStatusWaiverPending.
  ///
  /// In id, this message translates to:
  /// **'Menunggu persetujuan pembebasan'**
  String get billStatusWaiverPending;

  /// No description provided for @billStatusPaid.
  ///
  /// In id, this message translates to:
  /// **'Lunas'**
  String get billStatusPaid;

  /// No description provided for @billStatusWaived.
  ///
  /// In id, this message translates to:
  /// **'Dibebaskan'**
  String get billStatusWaived;

  /// No description provided for @billStatusCancelled.
  ///
  /// In id, this message translates to:
  /// **'Dibatalkan'**
  String get billStatusCancelled;

  /// No description provided for @billStatusInstallment.
  ///
  /// In id, this message translates to:
  /// **'Dicicil'**
  String get billStatusInstallment;

  /// No description provided for @homeBillsTitle.
  ///
  /// In id, this message translates to:
  /// **'Tagihan rumah'**
  String get homeBillsTitle;

  /// No description provided for @homeNextBill.
  ///
  /// In id, this message translates to:
  /// **'Tagihan berikutnya'**
  String get homeNextBill;

  /// No description provided for @homeSeeBills.
  ///
  /// In id, this message translates to:
  /// **'Lihat semua tagihan'**
  String get homeSeeBills;

  /// No description provided for @homeNoUnit.
  ///
  /// In id, this message translates to:
  /// **'Akun Anda belum terhubung ke rumah yang terverifikasi.'**
  String get homeNoUnit;
}

class _AppLocalizationsDelegate extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) => <String>['id'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'id':
      return AppLocalizationsId();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
