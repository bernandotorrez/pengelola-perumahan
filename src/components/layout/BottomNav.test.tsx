import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithRouter } from '@/test/renderWithRouter';
import { BottomNav } from './BottomNav';

describe('BottomNav', () => {
  it('renders all 5 items with active state and Darurat center link', async () => {
    renderWithRouter(<BottomNav />, { path: '/tagihan' });

    const links = await screen.findAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual(['Beranda', 'Tagihan', 'Darurat', 'Info', 'Akun']);
    expect(screen.getByRole('link', { name: 'Tagihan' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'Darurat' })).toHaveAttribute('href', '/darurat');
  });
});
