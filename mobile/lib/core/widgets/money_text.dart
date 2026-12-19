import 'package:flutter/material.dart';

import '../format/format.dart';

/// An amount in rupiah: `Rp 150.000`, tabular digits so columns line up, and read aloud as
/// `150.000 rupiah`.
class MoneyText extends StatelessWidget {
  const MoneyText(this.amount, {super.key, this.style});

  final int amount;
  final TextStyle? style;

  @override
  Widget build(BuildContext context) {
    final base = style ?? DefaultTextStyle.of(context).style;
    return Semantics(
      label: spokenRupiah(amount),
      child: ExcludeSemantics(
        child: Text(
          formatRupiah(amount),
          style: base.copyWith(fontFeatures: const [FontFeature.tabularFigures()]),
        ),
      ),
    );
  }
}
