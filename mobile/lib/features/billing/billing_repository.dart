import 'package:supabase_flutter/supabase_flutter.dart';

import '../../core/supabase/app_exception.dart';
import 'bill.dart';

/// Reads a resident's bills. Everything goes through RLS: the server decides which houses and
/// bills this account may see (docs/05 section 4, D29), the app only asks.
abstract interface class BillingRepository {
  Future<List<BillingUnit>> listUnits();

  Future<UnitBalance> getBalance(String unitId);

  /// Newest first. [offset] pages through older bills.
  Future<BillsBatch> listBills(String unitId, {int offset = 0, int limit = defaultPageSize});

  static const defaultPageSize = 20;
}

class SupabaseBillingRepository implements BillingRepository {
  SupabaseBillingRepository(this._client);

  final SupabaseClient _client;

  Future<T> _guard<T>(Future<T> Function() run) async {
    try {
      return await run();
    } on Object catch (error) {
      throw AppException.from(error);
    }
  }

  @override
  Future<List<BillingUnit>> listUnits() => _guard(() async {
    final rows = await _client.from('units').select('id, label').order('label');
    return rows.map(BillingUnit.fromJson).toList();
  });

  @override
  Future<UnitBalance> getBalance(String unitId) => _guard(() async {
    final result = await _client.rpc<Map<String, dynamic>>(
      'get_unit_balance',
      params: {'p_unit_id': unitId},
    );
    return UnitBalance.fromJson(result);
  });

  @override
  Future<BillsBatch> listBills(
    String unitId, {
    int offset = 0,
    int limit = BillingRepository.defaultPageSize,
  }) => _guard(() async {
    final rows = await _client
        .from('bills')
        .select(Bill.columns)
        .eq('unit_id', unitId)
        // Same order as the web: newest period first, then latest due date. `id` makes ties stable
        // so a page never repeats or skips a row.
        .order('period', ascending: false, nullsFirst: false)
        .order('due_date', ascending: false)
        .order('id')
        .range(offset, offset + limit - 1);
    return BillsBatch(bills: rows.map(Bill.fromJson).toList(), hasMore: rows.length == limit);
  });
}
