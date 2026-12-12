import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

test('secretary adds an asset and the resident opens its catalogue entry', async ({ page, browser }, testInfo) => {
  const name = `Kursi uji ${testInfo.project.name} ${Date.now()}`;
  await loginWithMfa(page, 'sekretaris@kir2.test', '/admin/aset');
  await page.getByRole('button', { name: 'Tambah aset' }).click();
  await page.getByLabel(/Nama aset/).fill(name);
  await page.getByLabel(/Jumlah total/).fill('50');
  await page.getByLabel('Lokasi simpan').fill('Gudang uji');
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Simpan', exact: true }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();

  const context = await browser.newContext({
    baseURL: testInfo.project.use.baseURL,
    viewport: testInfo.project.use.viewport,
    isMobile: testInfo.project.use.isMobile,
    hasTouch: testInfo.project.use.hasTouch,
  });
  const resident = await context.newPage();
  try {
    await resident.goto('/masuk?redirect=%2Faset');
    await resident.getByLabel(/Email/).fill('warga.c12@kir2.test');
    await resident.getByLabel(/Kata sandi/).fill('Password123!');
    await resident.getByRole('button', { name: 'Masuk' }).click();
    const asset = resident.getByRole('link', { name: new RegExp(name) });
    await expect(asset).toBeVisible();
    await expectNoA11yViolations(resident);
    await asset.click();
    await expect(resident.getByRole('heading', { name })).toBeVisible();
    await expect(resident.getByText('Gudang uji')).toBeVisible();
    await expectNoA11yViolations(resident);
  } finally {
    await context.close();
    const edit = page.getByRole('button', { name: `Ubah aset ${name}` });
    if (await edit.isVisible()) {
      await edit.click();
      await page.getByRole('checkbox', { name: 'Tampil di katalog' }).uncheck();
      await page.getByRole('button', { name: 'Simpan', exact: true }).click();
      await expect(page.getByText('Nonaktif', { exact: true }).last()).toBeVisible();
    }
    await unenrollCurrentUserFactors(page);
  }
});
