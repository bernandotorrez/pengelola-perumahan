import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BusinessProductForm } from './BusinessProductForm';

vi.mock('./BusinessMediaForm', () => ({ SingleBusinessPhoto: () => null }));

function setup(product: Record<string, unknown> | null = null) {
  const onSave = vi.fn();
  render(
    <BusinessProductForm product={product as never} pending={false} failed={false} onSave={onSave} />,
  );
  return onSave;
}

describe('BusinessProductForm price', () => {
  it('groups the price in thousands while typing and still saves the plain number', async () => {
    const user = userEvent.setup();
    const onSave = setup();
    await user.type(screen.getByLabelText(/Nama produk/), 'Bolu pandan');
    const price = screen.getByLabelText('Harga (Rp)');
    await user.type(price, '1250000');
    expect(price).toHaveValue('1.250.000');
    await user.clear(price);
    await user.type(price, 'ab15x000');
    expect(price).toHaveValue('15.000');
    await user.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ price: 15000 }), null);
  });
});

describe('BusinessProductForm description', () => {
  it('saves the trimmed description with the product', async () => {
    const user = userEvent.setup();
    const onSave = setup();
    await user.type(screen.getByLabelText(/Nama produk/), 'Bolu pandan');
    await user.type(screen.getByLabelText('Deskripsi produk'), '  Tanpa pengawet.  ');
    await user.type(screen.getByLabelText('Harga (Rp)'), '45000');
    await user.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Bolu pandan', description: 'Tanpa pengawet.', price: 45000 }),
      null,
    );
  });

  it('sends null when the description is left blank', async () => {
    const user = userEvent.setup();
    const onSave = setup();
    await user.type(screen.getByLabelText(/Nama produk/), 'Brownies');
    await user.type(screen.getByLabelText('Deskripsi produk'), '   ');
    await user.click(screen.getByRole('button', { name: 'Simpan' }));
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ description: null }), null);
  });

  it('starts with the stored description when editing', () => {
    setup({
      id: 'p-1',
      name: 'Bolu',
      description: 'Resep keluarga',
      price: 1000,
      price_is_starting: false,
      is_available: true,
      photo_path: null,
    });
    expect(screen.getByLabelText('Deskripsi produk')).toHaveValue('Resep keluarga');
  });

  it('limits the description to 500 characters', () => {
    setup();
    expect(screen.getByLabelText('Deskripsi produk')).toHaveAttribute('maxlength', '500');
  });
});
