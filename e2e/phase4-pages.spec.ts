import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

const ADMIN_PAGES: Array<[string, string]> = [
  ['/admin/fasilitas', 'Fasilitas'],
  ['/admin/maintenance', 'Perawatan'],
  ['/admin/vendor', 'Vendor'],
  ['/admin/dokumen', 'Dokumen'],
  ['/admin/audit', 'Audit'],
];

test('phase 4 admin pages render for super admin and pass axe', async ({ page }) => {
  test.setTimeout(180_000);
  await loginWithMfa(page, 'super_admin@kir2.test', '/admin');
  try {
    for (const [path, heading] of ADMIN_PAGES) {
      await page.goto(path);
      await expect(page.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('main h1').first()).toContainText(heading);
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await expectNoA11yViolations(page);
    }
  } finally {
    await unenrollCurrentUserFactors(page);
  }
});

test('resident documents and privacy tools pass axe', async ({ page }) => {
  await page.goto('/masuk');
  await page.getByLabel(/Email/).fill('warga.c12@kir2.test');
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/masuk'));
  for (const path of ['/dokumen', '/akun/privasi', '/notifikasi']) {
    await page.goto(path);
    await expect(page.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
    await page.waitForLoadState('networkidle').catch(() => undefined);
    await expectNoA11yViolations(page);
  }
  await page.goto('/akun/privasi');
  await expect(page.getByRole('button', { name: /Unduh data saya/i })).toBeVisible();
  await expect(page.getByRole('button', { name: /Hapus akun/i })).toBeVisible();
});
