import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';

test('resident creates a guest pass and shares a public QR without house or host details', async ({
  page,
  browser,
}) => {
  await page.goto('/masuk?redirect=%2Ftamu');
  await page.getByLabel(/Email/).fill('warga.c12@kir2.test');
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.getByRole('link', { name: 'Daftarkan tamu' }).click();
  await page.getByLabel(/Nama tamu/).fill('Tamu Sintetis');
  await page.getByLabel(/Nomor HP/).fill('08000000000');
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Buat kartu tamu' }).click();

  const whatsappLink = page.getByRole('link', { name: 'Bagikan via WhatsApp' });
  await expect(whatsappLink).toBeVisible();
  const href = await whatsappLink.getAttribute('href');
  const text = new URL(href!).searchParams.get('text');
  const cardUrl = text?.match(/https?:\/\/\S+\/g\/[A-Za-z0-9_-]{22}/)?.[0];
  expect(cardUrl).toBeDefined();

  const publicContext = await browser.newContext();
  try {
    const publicPage = await publicContext.newPage();
    await publicPage.goto(cardUrl!);
    await expect(publicPage.getByRole('img', { name: 'Kode QR kartu tamu' })).toBeVisible();
    await expect(publicPage.getByText('Tamu Sintetis', { exact: true })).toBeVisible();
    await expect(publicPage.getByText('Blok C', { exact: true })).toBeVisible();
    for (const privateValue of ['C-12', 'Bu Sari', '08000000000']) {
      await expect(publicPage.getByText(privateValue)).toHaveCount(0);
    }
    await expectNoA11yViolations(publicPage);
  } finally {
    await publicContext.close();
  }
});
