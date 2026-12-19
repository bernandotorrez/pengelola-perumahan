import 'dart:math' as math;

import 'package:flutter/painting.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:satupagar/app/theme/app_theme.dart';
import 'package:satupagar/app/theme/tokens.dart';

/// WCAG 2.x relative luminance and contrast ratio.
double _luminance(Color color) {
  double channel(double value) =>
      value <= 0.03928 ? value / 12.92 : math.pow((value + 0.055) / 1.055, 2.4).toDouble();
  return 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b);
}

double contrast(Color a, Color b) {
  final la = _luminance(a);
  final lb = _luminance(b);
  return (math.max(la, lb) + 0.05) / (math.min(la, lb) + 0.05);
}

/// Badge text is small, so every pair needs the AA ratio for normal text (docs/03 section 9).
void main() {
  Map<String, (Color, Color)> pairs(StatusColors c) => {
    'success': (c.successFg, c.successBg),
    'warning': (c.warningFg, c.warningBg),
    'danger': (c.dangerFg, c.dangerBg),
    'info': (c.infoFg, c.infoBg),
  };

  for (final entry in {'light': StatusColors.light, 'dark': StatusColors.dark}.entries) {
    for (final pair in pairs(entry.value).entries) {
      test('${entry.key} ${pair.key} badge text reaches 4.5:1', () {
        final (foreground, background) = pair.value;
        expect(contrast(foreground, background), greaterThanOrEqualTo(4.5));
      });
    }
  }

  test('the panic colour carries white text at 4.5:1', () {
    expect(contrast(const Color(0xFFFFFFFF), Tokens.panic), greaterThanOrEqualTo(4.5));
  });

  test(
    'the measure itself matches a ratio documented in docs/03 (primary-600 on white, 5.27:1)',
    () {
      expect(contrast(Tokens.primary600, Tokens.neutral0), closeTo(5.27, 0.02));
    },
  );
}
