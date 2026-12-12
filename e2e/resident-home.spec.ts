import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';

test('resident home shows the linked house and a callable security number', async ({ page }) => {
  await page.goto('/masuk');
  await page.getByLabel('Email').fill('warga.c12@kir2.test');
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk' }).click();

  await expect(page.getByRole('heading', { name: /Bu Sari/ })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/C-12 · RT/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Pengumuman terbaru' })).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByRole('link', { name: 'Darurat', exact: true }).click();
  await expect(page.getByText('Tekan dan tahan selama 3 detik.')).toBeVisible();
  await expect(page.getByRole('link', { name: /Telepon Pos Security/ })).toHaveAttribute(
    'href',
    /^tel:\+?\d+$/,
  );
  await expectNoA11yViolations(page);
});
