import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Plus } from '@/components/icons';
import { Button } from './button';

describe('Button', () => {
  it('lays out the icon and label as direct children of the button', () => {
    render(
      <Button size="sm">
        <Plus className="size-4" />
        <span>Tambah Rumah</span>
      </Button>,
    );

    const button = screen.getByRole('button', { name: 'Tambah Rumah' });
    expect(button.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByText('Tambah Rumah').parentElement).toBe(button);
  });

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
