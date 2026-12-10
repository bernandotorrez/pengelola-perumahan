import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';

test('resident can open account settings, security, and privacy', async ({ page }) => {
  await page.goto('/masuk');
  await page.getByLabel(/Email/).fill('warga.c12@kir2.test');
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/masuk'));
  await page.goto('/akun');
  const main = page.getByRole('main');
  await expect(main.getByLabel(/Nama lengkap/)).toHaveValue('Bu Sari');
  await expect(main.getByRole('link', { name: 'Tampilan', exact: true })).toBeVisible();
  const phone = main.getByLabel(/Nomor HP/);
  const previousPhone = await phone.inputValue();
  await phone.fill('081200000046');
  await main.getByRole('button', { name: 'Simpan', exact: true }).click();
  await expect(page.getByText('Profil tersimpan.')).toBeVisible();
  await page.reload();
  await expect(phone).toHaveValue('081200000046');
  await phone.fill(previousPhone);
  await main.getByRole('button', { name: 'Simpan', exact: true }).click();
  await expect(page.getByText('Profil tersimpan.')).toBeVisible();
  await expectNoA11yViolations(page);

  await main.getByRole('link', { name: 'Keamanan akun' }).click();
  await expect(main.getByRole('heading', { name: 'Ubah kata sandi' })).toBeVisible();
  await expect(main.getByRole('link', { name: 'Aktifkan verifikasi dua langkah' })).toBeVisible();
  await expectNoA11yViolations(page);

  await page.goto('/akun/privasi');
  await expect(main.getByRole('link', { name: 'Kebijakan Privasi' })).toHaveAttribute(
    'href',
    '/kebijakan-privasi',
  );
  await expect(main.getByRole('link', { name: 'Syarat Penggunaan' })).toHaveAttribute(
    'href',
    '/syarat-penggunaan',
  );
  await expectNoA11yViolations(page);
});
