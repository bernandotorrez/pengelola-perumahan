import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import {
  chosenAmount,
  FULL_PAYMENT,
  InstallmentPicker,
  type InstallmentChoice,
} from './InstallmentPicker';

const settings = { enabled: true, minAmount: 10000, maxCount: 12 };

function Harness({ enabled = true, remaining = 150000 }: { enabled?: boolean; remaining?: number }) {
  const [choice, setChoice] = useState<InstallmentChoice>(FULL_PAYMENT);
  return (
    <InstallmentPicker
      remaining={remaining}
      settings={{ ...settings, enabled }}
      value={choice}
      onChange={setChoice}
    />
  );
}

describe('InstallmentPicker', () => {
  it('shows nothing while installments are off for the estate', () => {
    const { container } = render(<Harness enabled={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('offers full payment, flexible and fixed installments with full payment selected', () => {
    render(<Harness />);
    expect(screen.getByRole('radio', { name: /Bayar lunas/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /Cicilan fleksibel/ })).not.toBeChecked();
    expect(screen.getByRole('radio', { name: /Cicilan beberapa kali/ })).not.toBeChecked();
  });

  it('refuses an amount under the minimum and says so', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('radio', { name: /Cicilan fleksibel/ }));
    await user.type(screen.getByRole('textbox'), '5000');
    expect(screen.getByText(/Minimal Rp 10\.000 per cicilan/)).toBeInTheDocument();
  });

  it('shows what is left after a valid flexible amount', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('radio', { name: /Cicilan fleksibel/ }));
    await user.type(screen.getByRole('textbox'), '50000');
    expect(screen.getByText('Setelah ini sisa Rp 100.000')).toBeInTheDocument();
  });

  it('fills the whole balance from the shortcut and says the bill will be settled', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('radio', { name: /Cicilan fleksibel/ }));
    await user.click(screen.getByRole('button', { name: 'Sisa penuh' }));
    expect(screen.getByText('Setelah ini tagihan lunas')).toBeInTheDocument();
  });

  it('shows the amount of each part for a fixed plan', async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole('radio', { name: /Cicilan beberapa kali/ }));
    expect(screen.getByText(/Nominal tiap cicilan Rp 37\.500/)).toBeInTheDocument();
  });
});

describe('chosenAmount', () => {
  it('is the whole balance for full payment', () => {
    expect(chosenAmount(FULL_PAYMENT, 150000, settings)).toBe(150000);
  });

  it('is the equal part for a fixed plan', () => {
    expect(chosenAmount({ mode: 'fixed', amount: null, count: 4 }, 150000, settings)).toBe(37500);
  });

  it('is null while a flexible amount is invalid', () => {
    expect(chosenAmount({ mode: 'flexible', amount: 5000, count: 4 }, 150000, settings)).toBeNull();
    expect(chosenAmount({ mode: 'flexible', amount: 50000, count: 4 }, 150000, settings)).toBe(50000);
  });
});
