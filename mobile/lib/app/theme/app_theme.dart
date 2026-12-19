import 'package:flutter/material.dart';

import 'tokens.dart';

/// Soft background plus the text colour measured on it, per status tone (docs/03 section 2.4).
@immutable
class StatusColors extends ThemeExtension<StatusColors> {
  const StatusColors({
    required this.successBg,
    required this.successFg,
    required this.warningBg,
    required this.warningFg,
    required this.dangerBg,
    required this.dangerFg,
    required this.infoBg,
    required this.infoFg,
    required this.panic,
  });

  final Color successBg;
  final Color successFg;
  final Color warningBg;
  final Color warningFg;
  final Color dangerBg;
  final Color dangerFg;
  final Color infoBg;
  final Color infoFg;

  /// Emergency solid colour; text on it is always white.
  final Color panic;

  static const light = StatusColors(
    successBg: Tokens.success50,
    successFg: Tokens.success800,
    warningBg: Tokens.warning50,
    warningFg: Tokens.warning800,
    dangerBg: Tokens.danger50,
    dangerFg: Tokens.danger800,
    infoBg: Tokens.info50,
    infoFg: Tokens.info800,
    panic: Tokens.panic,
  );

  static const dark = StatusColors(
    successBg: Color(0xFF16301F),
    successFg: Tokens.darkSuccess,
    warningBg: Color(0xFF33290F),
    warningFg: Tokens.darkWarning,
    dangerBg: Color(0xFF3A1B1B),
    dangerFg: Tokens.darkDanger,
    infoBg: Color(0xFF172A3F),
    infoFg: Tokens.darkInfo,
    panic: Tokens.panic,
  );

  @override
  StatusColors copyWith({
    Color? successBg,
    Color? successFg,
    Color? warningBg,
    Color? warningFg,
    Color? dangerBg,
    Color? dangerFg,
    Color? infoBg,
    Color? infoFg,
    Color? panic,
  }) {
    return StatusColors(
      successBg: successBg ?? this.successBg,
      successFg: successFg ?? this.successFg,
      warningBg: warningBg ?? this.warningBg,
      warningFg: warningFg ?? this.warningFg,
      dangerBg: dangerBg ?? this.dangerBg,
      dangerFg: dangerFg ?? this.dangerFg,
      infoBg: infoBg ?? this.infoBg,
      infoFg: infoFg ?? this.infoFg,
      panic: panic ?? this.panic,
    );
  }

  @override
  StatusColors lerp(ThemeExtension<StatusColors>? other, double t) {
    if (other is! StatusColors) return this;
    return StatusColors(
      successBg: Color.lerp(successBg, other.successBg, t)!,
      successFg: Color.lerp(successFg, other.successFg, t)!,
      warningBg: Color.lerp(warningBg, other.warningBg, t)!,
      warningFg: Color.lerp(warningFg, other.warningFg, t)!,
      dangerBg: Color.lerp(dangerBg, other.dangerBg, t)!,
      dangerFg: Color.lerp(dangerFg, other.dangerFg, t)!,
      infoBg: Color.lerp(infoBg, other.infoBg, t)!,
      infoFg: Color.lerp(infoFg, other.infoFg, t)!,
      panic: Color.lerp(panic, other.panic, t)!,
    );
  }
}

/// Minimum touch target (docs/03-design-system-mobile section 3). Security screens use 56.
const minTouchTarget = 48.0;

abstract final class AppTheme {
  static final light = _build(
    brightness: Brightness.light,
    scheme: const ColorScheme(
      brightness: Brightness.light,
      primary: Tokens.primary600,
      onPrimary: Tokens.neutral0,
      primaryContainer: Tokens.primary50,
      onPrimaryContainer: Tokens.primary800,
      secondary: Tokens.accent600,
      onSecondary: Tokens.neutral0,
      secondaryContainer: Tokens.accent50,
      onSecondaryContainer: Tokens.accent700,
      error: Tokens.danger600,
      onError: Tokens.neutral0,
      surface: Tokens.neutral0,
      onSurface: Tokens.neutral900,
      onSurfaceVariant: Tokens.neutral600,
      outline: Tokens.neutral400,
      outlineVariant: Tokens.neutral200,
      surfaceContainerLowest: Tokens.bg,
      surfaceContainerLow: Tokens.neutral50,
    ),
    scaffold: Tokens.bg,
    status: StatusColors.light,
    focus: Tokens.info700,
  );

  static final dark = _build(
    brightness: Brightness.dark,
    scheme: const ColorScheme(
      brightness: Brightness.dark,
      primary: Tokens.darkPrimary,
      onPrimary: Tokens.darkOnPrimary,
      primaryContainer: Tokens.darkSurfaceRaised,
      onPrimaryContainer: Tokens.darkPrimary,
      secondary: Tokens.darkAccent,
      onSecondary: Tokens.darkOnPrimary,
      error: Tokens.darkDanger,
      onError: Tokens.darkOnPrimary,
      surface: Tokens.darkSurface,
      onSurface: Tokens.darkText,
      onSurfaceVariant: Tokens.darkTextMuted,
      outline: Tokens.darkBorderControl,
      outlineVariant: Tokens.darkDivider,
      surfaceContainerLowest: Tokens.darkBg,
      surfaceContainerLow: Tokens.darkSurfaceRaised,
    ),
    scaffold: Tokens.darkBg,
    status: StatusColors.dark,
    focus: Tokens.darkInfo,
  );

  static ThemeData _build({
    required Brightness brightness,
    required ColorScheme scheme,
    required Color scaffold,
    required StatusColors status,
    required Color focus,
  }) {
    final base = ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: scheme,
      scaffoldBackgroundColor: scaffold,
      // Plus Jakarta Sans is not bundled yet (needs .ttf files, docs-mobile/08 TM0.03);
      // until then Material falls back to the system font.
      visualDensity: VisualDensity.standard,
      focusColor: focus.withValues(alpha: 0.24),
      extensions: [status],
    );

    final text = base.textTheme.copyWith(
      displaySmall: base.textTheme.displaySmall?.copyWith(
        fontSize: 28,
        height: 36 / 28,
        fontWeight: FontWeight.w700,
      ),
      headlineSmall: base.textTheme.headlineSmall?.copyWith(
        fontSize: 22,
        height: 28 / 22,
        fontWeight: FontWeight.w700,
      ),
      titleMedium: base.textTheme.titleMedium?.copyWith(
        fontSize: 18,
        height: 24 / 18,
        fontWeight: FontWeight.w600,
      ),
      bodyLarge: base.textTheme.bodyLarge?.copyWith(
        fontSize: 16,
        height: 24 / 16,
      ),
      bodyMedium: base.textTheme.bodyMedium?.copyWith(
        fontSize: 14,
        height: 20 / 14,
      ),
      labelLarge: base.textTheme.labelLarge?.copyWith(
        fontSize: 16,
        height: 20 / 16,
        fontWeight: FontWeight.w600,
      ),
    );

    const buttonShape = RoundedRectangleBorder(
      borderRadius: BorderRadius.all(Radius.circular(12)),
    );
    const buttonSize = Size(64, minTouchTarget);

    return base.copyWith(
      textTheme: text,
      appBarTheme: AppBarTheme(
        backgroundColor: scaffold,
        foregroundColor: scheme.onSurface,
        elevation: 0,
        scrolledUnderElevation: 0,
        titleTextStyle: text.titleMedium?.copyWith(color: scheme.onSurface),
      ),
      cardTheme: CardThemeData(
        color: scheme.surface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: scheme.outlineVariant),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          minimumSize: buttonSize,
          shape: buttonShape,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: buttonSize,
          shape: buttonShape,
          side: BorderSide(color: scheme.outline),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          minimumSize: buttonSize,
          shape: buttonShape,
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: scheme.outline),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: scheme.outline),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: focus, width: 2),
        ),
        contentPadding: const EdgeInsets.symmetric(
          horizontal: 16,
          vertical: 14,
        ),
      ),
    );
  }
}
