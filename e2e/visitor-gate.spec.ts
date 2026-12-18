import { expect, test, type Page } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';

async function signIn(page: Page, email: string, path: string) {
  await page.goto(`/masuk?redirect=${encodeURIComponent(path)}`);
  await page.getByLabel(/Email/).fill(email);
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.waitForURL(`**${path}`);
}

test('security checks a visitor in by manual code and records checkout from the inside list', async ({ page, browser }) => {
  const visitor = `Tamu Gerbang ${Date.now()}`;
  await signIn(page, 'warga.c12@kir2.test', '/tamu');
  await page.getByRole('link', { name: 'Daftarkan tamu' }).click();
  await page.getByLabel(/Nama tamu/).fill(visitor);
  await page.getByRole('button', { name: 'Buat kartu tamu' }).click();
  const link = page.getByRole('link', { name: 'Bagikan via WhatsApp' });
  await expect(link).toBeVisible();
  const href = await link.getAttribute('href');
  const note = href && new URL(href).searchParams.get('text');
  const visitorUrl = note?.match(/https?:\/\/\S+\/g\/[A-Za-z0-9_-]{22}/)?.[0];
  if (!visitorUrl) throw new Error('Visitor card URL is missing');
  const code = note?.match(/kode ([0-9]{6}) /)?.[1];
  if (!code) throw new Error('Missing six-digit code');
  await expect(page.getByText(code, { exact: true })).toBeVisible();
  await page.goto('/tamu');
  await page.getByRole('link', { name: `Detail kartu tamu ${visitor}` }).click();
  await page.reload();
  await expect(page.getByRole('img', { name: 'Kode QR kartu tamu' })).toBeVisible();
  await expect(page.getByText(visitorUrl, { exact: true })).toBeVisible();
  await expect(page.getByText(code, { exact: true })).toBeVisible();
  await expectNoA11yViolations(page);

  const securityContext = await browser.newContext();
  try {
    const security = await securityContext.newPage();
    await signIn(security, 'security1@kir2.test', '/security/scan');
    await security.getByLabel('Kode atau tautan kartu tamu').fill(test.info().project.name === 'pixel-7' ? code : visitorUrl);
    await security.getByRole('button', { name: 'Periksa kartu tamu' }).click();
    await expect(security.getByRole('heading', { name: visitor })).toBeVisible();
    await expect(security.getByText('Rumah tujuan C-12')).toBeVisible();
    await expectNoA11yViolations(security);
    await security.getByRole('button', { name: 'Izinkan Masuk' }).click();
    await expect(security.getByText('Tamu sudah dicatat masuk.')).toBeVisible();
    await security.getByRole('link', { name: 'Tamu di dalam' }).click();
    const inside = security.getByRole('list', { name: 'Tamu di dalam' });
    const row = inside.getByRole('listitem').filter({ hasText: visitor });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: 'Catat Keluar' }).click();
    await expect(security.getByText('Tamu sudah dicatat keluar.')).toBeVisible();
    await expect(row).toHaveCount(0);
    const history = security.getByRole('list', { name: 'Riwayat kunjungan' });
    await expect(history.getByRole('listitem').filter({ hasText: visitor })).toContainText('Sudah keluar');
  } finally {
    await securityContext.close();
  }
});
