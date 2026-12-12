import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';

test('a resident can publish a report with photos and comment on it', async ({ page }) => {
  const title = `Lampu jalan padam ${Date.now()}`;
  await page.goto('/masuk?redirect=%2Flapor%2Fbaru');
  await page.getByLabel(/Email/).fill('warga.c12@kir2.test');
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.getByLabel(/Kategori/).selectOption('noise');
  await expect(page.getByLabel('Visibilitas')).toBeDisabled();
  await expect(page.getByLabel('Visibilitas')).toHaveValue('private');
  await page.getByLabel(/Kategori/).selectOption('street_light');
  await page.getByLabel(/Judul laporan/).fill(title);
  await page.getByLabel(/Uraian kejadian/).fill('Lampu mati di dekat belokan jalan.');
  await page.getByLabel('Visibilitas').selectOption('public');

  const fileData = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas is unavailable');
    context.fillStyle = '#49543A';
    context.fillRect(0, 0, 64, 64);
    return canvas.toDataURL('image/png').slice('data:image/png;base64,'.length);
  });
  const buffer = Buffer.from(fileData, 'base64');
  await page.locator('input[type=file][multiple]').setInputFiles([
    { name: 'lampu-01.png', mimeType: 'image/png', buffer },
    { name: 'lampu-02.png', mimeType: 'image/png', buffer },
  ]);
  await expect(page.getByText('lampu-02.png')).toBeVisible();
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Kirim laporan' }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  const photo = page.getByRole('img', { name: `${title}, foto 2 dari 2` });
  await expect(photo).toBeVisible();
  await expect
    .poll(() => photo.evaluate((element) => (element as HTMLImageElement).naturalWidth))
    .toBeGreaterThan(0);
  await page.getByLabel(/Tulis komentar/).fill('Lokasi di samping taman.');
  await page.getByRole('button', { name: 'Kirim komentar' }).click();
  await expect(page.getByText('Lokasi di samping taman.')).toBeVisible();
  await expectNoA11yViolations(page);

  await page.goto('/lapor');
  await expect(page.getByRole('link', { name: title })).toBeVisible();
  await page.getByRole('tab', { name: 'Laporan Sekitar' }).click();
  await expect(page.getByRole('link', { name: title })).toBeVisible();
});
