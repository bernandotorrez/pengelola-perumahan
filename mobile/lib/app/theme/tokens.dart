import 'package:flutter/painting.dart';

/// Design tokens from docs/03-design-system.md section 2. The contrast ratios in that document
/// were measured for exactly these pairs: do not invent new pairs without measuring them.
/// Widgets never write hex values; they read the theme.
abstract final class Tokens {
  // Primary: "Hijau Asri".
  static const primary50 = Color(0xFFE8F5F1);
  static const primary600 = Color(0xFF0B7A64);
  static const primary700 = Color(0xFF08614F);
  static const primary800 = Color(0xFF064C3E);

  // Accent: "Terakota".
  static const accent50 = Color(0xFFFBEFE8);
  static const accent600 = Color(0xFFB4532A);
  static const accent700 = Color(0xFF93401F);

  // Neutral: "Abu Daun".
  static const neutral0 = Color(0xFFFFFFFF);
  static const bg = Color(0xFFFAF8F5);
  static const neutral50 = Color(0xFFF4F6F5);
  static const neutral200 = Color(0xFFD3D9D6);
  static const neutral400 = Color(0xFF7D8983);
  static const neutral600 = Color(0xFF4F5B56);
  static const neutral900 = Color(0xFF1C2421);

  // Semantic, soft background and the text colour measured on it.
  static const success50 = Color(0xFFE9F7EE);
  static const success800 = Color(0xFF0F5C2D);
  static const success700 = Color(0xFF157A3D);
  static const warning50 = Color(0xFFFEF5E7);
  static const warning800 = Color(0xFF7A4505);
  static const warning700 = Color(0xFFA15C07);
  static const danger50 = Color(0xFFFDECEC);
  static const danger800 = Color(0xFF8E1B1B);
  static const danger600 = Color(0xFFC62828);
  static const info50 = Color(0xFFEAF2FB);
  static const info800 = Color(0xFF164A84);
  static const info700 = Color(0xFF1D5FA8);

  /// The emergency colour. Used for nothing else.
  static const panic = danger600;

  // Dark mode (docs/03 section 2.2). Security accounts default to it.
  static const darkBg = Color(0xFF0F1A17);
  static const darkSurface = Color(0xFF17241F);
  static const darkSurfaceRaised = Color(0xFF1F2E29);
  static const darkText = Color(0xFFECF2EF);
  static const darkTextMuted = Color(0xFFA9B8B1);
  static const darkBorderControl = Color(0xFF6B7B74);
  static const darkDivider = Color(0xFF2B3A35);
  static const darkPrimary = Color(0xFF4FC9A8);
  static const darkOnPrimary = Color(0xFF062019);
  static const darkAccent = Color(0xFFF0A07A);
  static const darkSuccess = Color(0xFF6FD39A);
  static const darkWarning = Color(0xFFF5C04A);
  static const darkDanger = Color(0xFFFF8A80);
  static const darkInfo = Color(0xFF8DBDF5);
}
