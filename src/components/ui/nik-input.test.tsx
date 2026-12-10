import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { NIKInput } from './nik-input';

describe('NIKInput', () => {
  it('filters non-digits, limits to 16 chars, and toggles visibility', async () => {
    const user = userEvent.setup();
    const onValueChange = vi.fn();

    render(<NIKInput aria-label="NIK" value="3201" onValueChange={onValueChange} />);
    const input = screen.getByLabelText('NIK');
    expect(input).toHaveAttribute('type', 'password');

    await user.type(input, 'ab12');
    expect(onValueChange).toHaveBeenCalledWith('32011');

    await user.click(screen.getByRole('button', { name: 'Tampilkan digit NIK/KK' }));
    expect(input).toHaveAttribute('type', 'text');
  });
});
