import { Money } from '@/components/common/Money';

/** The components a bill is made of ("Iuran Kas Rp 20.000", ...). Renders nothing for bills without items. */
export function BillBreakdown({ items }: { items: Array<{ name: string; amount: number }> }) {
  if (items.length === 0) return null;
  return (
    <ul className="mt-1 space-y-0.5 text-sm text-text-muted">
      {items.map((item) => (
        <li key={item.name} className="flex justify-between gap-4">
          <span>{item.name}</span>
          <Money amount={item.amount} />
        </li>
      ))}
    </ul>
  );
}
