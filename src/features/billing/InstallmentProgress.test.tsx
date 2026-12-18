import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { InstallmentProgress } from './InstallmentProgress';

describe('InstallmentProgress', () => {
  it('shows the paid share as a progress bar with the figures in words', () => {
    render(<InstallmentProgress amount={150000} paid={120000} />);
    const bar = screen.getByRole('progressbar', { name: 'Progres pembayaran' });
    expect(bar).toHaveAttribute('aria-valuenow', '120000');
    expect(bar).toHaveAttribute('aria-valuemax', '150000');
    expect(screen.getByText(/sisa/)).toHaveTextContent('Rp 120.000 dari Rp 150.000');
    expect(screen.getByText(/sisa/)).toHaveTextContent('sisa Rp 30.000');
  });
});
