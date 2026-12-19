import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';

import '../l10n/app_localizations.dart';

/// Bottom navigation for residents (docs-mobile/03 section 4). More destinations (guests,
/// notifications) are added as their screens are built; the branches in `router.dart` and the
/// destinations here must stay in the same order.
class ResidentShell extends StatelessWidget {
  const ResidentShell({required this.navigationShell, super.key});

  final StatefulNavigationShell navigationShell;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      body: navigationShell,
      bottomNavigationBar: NavigationBar(
        selectedIndex: navigationShell.currentIndex,
        // Tapping the current tab again returns to its first screen.
        onDestinationSelected: (index) =>
            navigationShell.goBranch(index, initialLocation: index == navigationShell.currentIndex),
        destinations: [
          NavigationDestination(
            icon: const Icon(LucideIcons.house),
            label: l10n.navHome,
          ),
          NavigationDestination(
            icon: const Icon(LucideIcons.receipt),
            label: l10n.navBills,
          ),
          NavigationDestination(
            icon: const Icon(LucideIcons.menu),
            label: l10n.navMore,
          ),
        ],
      ),
    );
  }
}
