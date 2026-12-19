import 'package:flutter/material.dart';

import '../../app/theme/app_theme.dart';

enum StatusTone { success, warning, danger, info, neutral }

/// Status as colour, icon and label together, never colour alone (docs/03 section 2.4, WCAG 1.4.1).
class StatusBadge extends StatelessWidget {
  const StatusBadge({required this.label, required this.tone, required this.icon, super.key});

  final String label;
  final StatusTone tone;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    // A theme without the extension (a bare MaterialApp) still gets readable, measured colours.
    final status = theme.extension<StatusColors>() ?? StatusColors.light;
    final (Color background, Color foreground) = switch (tone) {
      StatusTone.success => (status.successBg, status.successFg),
      StatusTone.warning => (status.warningBg, status.warningFg),
      StatusTone.danger => (status.dangerBg, status.dangerFg),
      StatusTone.info => (status.infoBg, status.infoFg),
      StatusTone.neutral => (
        theme.colorScheme.surfaceContainerLow,
        theme.colorScheme.onSurfaceVariant,
      ),
    };
    return DecoratedBox(
      decoration: BoxDecoration(color: background, borderRadius: BorderRadius.circular(999)),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 14, color: foreground),
            const SizedBox(width: 6),
            Flexible(
              child: Text(
                label,
                style: theme.textTheme.labelSmall?.copyWith(
                  color: foreground,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
