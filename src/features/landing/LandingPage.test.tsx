import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithRouter } from '@/test/renderWithRouter';
import { LandingPage } from './LandingPage';

async function renderLanding() {
  renderWithRouter(<LandingPage />, {
    path: '/',
    extraRoutes: { '/kebijakan-privasi': () => null, '/syarat-penggunaan': () => null },
  });
  return screen.findByRole('heading', { level: 1 });
}

describe('LandingPage', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('leads with one h1 and the price tiers by number of homes', async () => {
    const h1 = await renderLanding();
    expect(h1).toHaveTextContent('Iuran lancar, gerbang aman, warga tenang.');
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);

    const pricing = document.getElementById('harga');
    expect(pricing).not.toBeNull();
    const box = within(pricing as HTMLElement);
    expect(box.getByText('Sampai 100 rumah')).toBeInTheDocument();
    expect(box.getByText('101–200 rumah')).toBeInTheDocument();
    expect(box.getByText('401–500 rumah')).toBeInTheDocument();
    for (const price of ['100.000', '200.000', '300.000', '400.000', '500.000']) {
      expect(box.getAllByText(new RegExp(`Rp\\s?${price.replace('.', '\\.')}`)).length).toBeGreaterThan(0);
    }
    expect(box.getByText('Semua fitur sudah termasuk di setiap paket')).toBeInTheDocument();
    expect(box.getByText('Cicilan IPL fleksibel')).toBeInTheDocument();
  });

  it('switches the phone screen when another feature is picked', async () => {
    await renderLanding();
    const user = userEvent.setup();
    const panic = screen.getByRole('tabpanel', { name: /Tombol darurat/ });
    expect(within(panic).getByText('Alarm terkirim ke security')).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /Iuran IPL digital/ }));
    const billing = screen.getByRole('tabpanel', { name: /Iuran IPL digital/ });
    expect(within(billing).getByText('Kirim bukti pembayaran')).toBeInTheDocument();
    expect(screen.queryByRole('tabpanel', { name: /Tombol darurat/ })).not.toBeInTheDocument();
  });

  it('highlights that every transfer proof is checked by AI in the background', async () => {
    await renderLanding();
    expect(screen.getByRole('heading', { name: 'Bukti transfer dicek AI' })).toBeInTheDocument();
    expect(screen.getByText(/Bila diaktifkan pengurus/)).toBeInTheDocument();
    expect(screen.getByText(/Bendahara tetap menyetujui/)).toBeInTheDocument();
  });

  it('shows the content of the chosen role', async () => {
    await renderLanding();
    const user = userEvent.setup();
    await user.click(screen.getByRole('tab', { name: 'Security' }));
    expect(screen.getByText('Sigap di gerbang')).toBeInTheDocument();
  });

  it('hides the demo buttons until a WhatsApp number is configured', async () => {
    await renderLanding();
    expect(screen.queryByRole('link', { name: /Minta demo/ })).not.toBeInTheDocument();
  });

  it('links the demo buttons to WhatsApp when a number is configured', async () => {
    vi.stubEnv('VITE_SALES_WHATSAPP', '+62 812-3456-7890');
    await renderLanding();
    const link = screen.getByRole('link', { name: 'Minta demo' });
    expect(link).toHaveAttribute('href', expect.stringMatching(/^https:\/\/wa\.me\/6281234567890\?text=/));
  });

  it('puts its own title, canonical link and structured data in the document head', async () => {
    const { unmount } = renderWithRouter(<LandingPage />, {
      path: '/',
      extraRoutes: { '/kebijakan-privasi': () => null, '/syarat-penggunaan': () => null },
    });
    await screen.findByRole('heading', { level: 1 });

    expect(document.title).toBe('SatuPagar: Aplikasi Pengelola Perumahan untuk RW & RT');
    expect(document.head.querySelector('link[rel="canonical"]')).toHaveAttribute(
      'href',
      'https://satupagar.web.id/',
    );
    expect(document.head.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(3);

    unmount();
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
    expect(document.head.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(0);
  });

  it('keeps the header in a sticky bar and folds the links into a menu on small screens', async () => {
    await renderLanding();
    const user = userEvent.setup();
    const header = screen.getByRole('banner');
    expect(header.className).toContain('sticky');

    const toggle = screen.getByRole('button', { name: 'Buka menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById('landing-menu')).toBeNull();

    await user.click(toggle);
    expect(screen.getByRole('button', { name: 'Tutup menu' })).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById('landing-menu')).not.toBeNull();

    await user.keyboard('{Escape}');
    expect(document.getElementById('landing-menu')).toBeNull();
  });

  it('lists the legal pages in the footer', async () => {
    await renderLanding();
    expect(screen.getByRole('link', { name: 'Kebijakan Privasi' })).toHaveAttribute('href', '/kebijakan-privasi');
    expect(screen.getByRole('link', { name: 'Syarat Penggunaan' })).toHaveAttribute('href', '/syarat-penggunaan');
  });
});
