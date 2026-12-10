import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from './button';

describe('Button', () => {
  it('sets aria-busy, disabled, and loadingText when loading', () => {
    render(
      <Button loading loadingText="Menyimpan…">
        Simpan
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Menyimpan…' });
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toBeDisabled();
  });
});
