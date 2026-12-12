import { expect, test, type Page } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';

async function signIn(page: Page, email: string, path: string) {
  await page.goto(`/masuk?redirect=${encodeURIComponent(path)}`);
  await page.getByLabel(/Email/).fill(email);
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await page.waitForURL(`**${path}`);
}

test('a resident approves a walk-in visitor and security can record a courier', async ({ page, browser }) => {
  const name = `Tamu Tanpa QR ${Date.now()}`;
  const hostContext = await browser.newContext();
  try {
    const host = await hostContext.newPage();
    await signIn(host, 'warga.c12@kir2.test', '/tamu');
    await signIn(page, 'security1@kir2.test', '/security/tamu/baru');
    await page.getByLabel(/Rumah tujuan/).fill('C-12');
    await page.getByRole('button', { name: 'C-12', exact: true }).click();
    await page.getByLabel(/Nama tamu/).fill(name);
    await page.getByLabel(/Keperluan/).fill('Kunjungan sintetis');
    await page.getByRole('button', { name: 'Minta izin tuan rumah' }).click();
    await expect(page.getByRole('heading', { name })).toBeVisible();
    const pending = host
      .getByRole('listitem')
      .filter({ hasText: name })
      .filter({ has: host.getByRole('button', { name: 'Izinkan', exact: true }) });
    await expect(pending).toBeVisible({ timeout: 15_000 });
    await expectNoA11yViolations(host);
    await pending.getByRole('button', { name: 'Izinkan', exact: true }).click();
    const admitted = page.getByRole('listitem').filter({ hasText: name }).filter({
      has: page.getByRole('button', { name: 'Catat Keluar' }),
    });
    await expect(admitted).toBeVisible({ timeout: 15_000 });
    await admitted.getByRole('button', { name: 'Catat Keluar' }).click();
    await expect(admitted).toHaveCount(0);

    await page.getByRole('link', { name: 'Kurir / Ojek Online' }).click();
    await page.getByLabel(/Rumah tujuan/).fill('C-12');
    await page.getByRole('button', { name: 'C-12', exact: true }).click();
    await page.getByRole('button', { name: 'Kurir ke C-12', exact: true }).click();
    const courier = page.getByRole('listitem').filter({ hasText: 'Tamu tanpa nama' });
    await expect(courier.first()).toBeVisible();
    await courier.first().getByRole('button', { name: 'Catat Keluar' }).click();
  } finally {
    await hostContext.close();
  }
});
