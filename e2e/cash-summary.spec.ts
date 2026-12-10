import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';

test('resident cash summary exposes categories and an accessible chart and table', async ({
  page,
}) => {
  await page.goto('/masuk?redirect=%2Fkas');
  await page.getByLabel(/Email/).fill('warga.c12@kir2.test');
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(
    page.getByRole('heading', { name: 'Pemasukan dan pengeluaran per kategori' }),
  ).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Lihat sebagai tabel' }).click();
  await expect(page.getByRole('region', { name: 'Tabel tren kas 12 bulan' })).toBeVisible();
  await expectNoA11yViolations(page);
});
