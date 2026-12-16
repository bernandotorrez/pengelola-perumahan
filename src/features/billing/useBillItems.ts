import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { listBillItems } from './api';

/** Component lines per bill id, fetched once for a whole list of bills. */
export function useBillItems(billIds: string[]) {
  const query = useQuery({
    queryKey: ['billing', 'bill-items', billIds],
    queryFn: () => listBillItems(billIds),
    enabled: billIds.length > 0,
  });
  return useMemo(() => {
    const byBill = new Map<string, Array<{ name: string; amount: number }>>();
    for (const item of query.data ?? []) {
      byBill.set(item.bill_id, [...(byBill.get(item.bill_id) ?? []), { name: item.name, amount: item.amount }]);
    }
    return byBill;
  }, [query.data]);
}
