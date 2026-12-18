import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import type { OpenBillOption } from './api';
import type { AllocationRow } from './installments';
import { MonthAllocationPicker } from './MonthAllocationPicker';

const bills: OpenBillOption[] = [
  { id: 'a', description: 'IPL 11/2026', period: '2026-11-01', amount: 150000, paid_amount: 50000, status: 'unpaid' },
  { id: 'b', description: 'IPL 12/2026', period: '2026-12-01', amount: 150000, paid_amount: 0, status: 'unpaid' },
];

function Harness({ initial, payment }: { initial: AllocationRow[]; payment: number }) {
  const [rows, setRows] = useState(initial);
  return <MonthAllocationPicker rows={rows} bills={bills} paymentAmount={payment} onChange={setRows} />;
}

describe('MonthAllocationPicker', () => {
  it('says the month is settled when the amount equals what it still owes', () => {
    render(<Harness initial={[{ billId: 'a', amount: 100000 }]} payment={100000} />);
    expect(screen.getByText('Setelah disetujui, bulan ini lunas')).toBeInTheDocument();
  });

  it('shows what is left after a part payment', () => {
    render(<Harness initial={[{ billId: 'b', amount: 50000 }]} payment={50000} />);
    expect(screen.getByText('Setelah disetujui, sisa bulan ini Rp 100.000')).toBeInTheDocument();
  });

  it('warns when the amounts add up to more than was paid', () => {
    render(<Harness initial={[{ billId: 'b', amount: 90000 }]} payment={50000} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Jumlah alokasi melebihi nominal yang dibayar.');
  });

  it('adds another month and keeps the last row from being removed', async () => {
    const user = userEvent.setup();
    render(<Harness initial={[{ billId: 'a', amount: 100000 }]} payment={250000} />);
    expect(screen.getByRole('button', { name: 'Hapus baris bulan' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /Tambah bulan/ }));
    expect(screen.getAllByRole('button', { name: 'Hapus baris bulan' })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /Tambah bulan/ })).not.toBeInTheDocument();
  });
});
