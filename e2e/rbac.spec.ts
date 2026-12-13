import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

test.describe('per-estate RBAC', () => {
  test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || isMobile, 'desktop flow');
  test.setTimeout(240_000);

  test('a custom role gives a secretary the treasurer pages, and deleting it takes them away', async ({ page }) => {
    const roleName = `Wakil Bendahara ${Date.now().toString().slice(-5)}`;

    // 1. Super admin builds the role and gives it to Bu Ani (sekretaris).
    await loginWithMfa(page, 'super_admin@kir2.test', '/admin/pengaturan/peran');
    try {
      await page.getByRole('tab', { name: 'Peran kustom' }).click();
      await expectNoA11yViolations(page);
      await page.getByRole('button', { name: 'Buat peran kustom' }).click();
      const dialog = page.getByRole('dialog', { name: 'Buat peran kustom' });
      await dialog.getByLabel(/Nama peran/).fill(roleName);
      await dialog.getByRole('checkbox', { name: /Bendahara/ }).check();
      await expect(dialog.getByText('Admin Sistem tidak bisa dimasukkan', { exact: false })).toBeVisible();
      await dialog.getByRole('button', { name: 'Buat peran' }).click();
      await expect(page.getByText(`Peran kustom "${roleName}" dibuat.`)).toBeVisible({ timeout: 15_000 });

      await page.getByRole('button', { name: `Kelola pemegang ${roleName}` }).click();
      const holders = page.getByRole('dialog', { name: `Pemegang ${roleName}` });
      await holders.getByLabel('Cari nama akun').fill('Bu Ani');
      await holders.getByRole('combobox', { name: 'Akun', exact: true }).click();
      await page.getByRole('option', { name: /Bu Ani Sekretaris/ }).click();
      await holders.getByRole('button', { name: 'Tetapkan' }).click();
      await expect(page.getByText(/sekarang memegang/)).toBeVisible({ timeout: 15_000 });
    } finally {
      await unenrollCurrentUserFactors(page);
    }

    // 2. Bu Ani can now open a treasurer-only page and sees it in the menu.
    await page.evaluate(() => localStorage.clear());
    await loginWithMfa(page, 'sekretaris@kir2.test', '/admin/tagihan/tarif');
    try {
      await expect(page).toHaveURL(/\/admin\/tagihan\/tarif/);
      await page.getByRole('button', { name: 'Keuangan' }).click().catch(() => undefined);
      await expect(page.getByRole('navigation', { name: 'Menu utama' }).getByRole('link', { name: 'Tarif IPL' })).toBeVisible();
    } finally {
      await unenrollCurrentUserFactors(page);
    }

    // 3. Deleting the custom role removes the access again.
    await page.evaluate(() => localStorage.clear());
    await loginWithMfa(page, 'super_admin@kir2.test', '/admin/pengaturan/peran');
    try {
      await page.getByRole('tab', { name: 'Peran kustom' }).click();
      await page.getByRole('button', { name: `Hapus ${roleName}` }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Hapus peran' }).click();
      await expect(page.getByText(`Peran kustom "${roleName}" dihapus.`)).toBeVisible({ timeout: 15_000 });
    } finally {
      await unenrollCurrentUserFactors(page);
    }
    await page.evaluate(() => localStorage.clear());
    await loginWithMfa(page, 'sekretaris@kir2.test', '/admin');
    try {
      await page.goto('/admin/tagihan/tarif');
      await expect(page).toHaveURL(/\/403/);
    } finally {
      await unenrollCurrentUserFactors(page);
    }
  });

  test('hiding a page from a role removes it from their menu and blocks the route, reset restores it', async ({ page }) => {
    await loginWithMfa(page, 'super_admin@kir2.test', '/admin/pengaturan/peran');
    try {
      await page.getByRole('tab', { name: 'Akses menu' }).click();
      await expectNoA11yViolations(page);
      const cell = page.getByRole('checkbox', { name: /Bendahara dapat membuka Tarif IPL/ });
      await expect(cell).toBeChecked();
      await cell.click();
      await expect(cell).not.toBeChecked();
      await expect(page.getByText(/Tarif IPL disembunyikan dari Bendahara/)).toBeVisible({ timeout: 15_000 });
    } finally {
      await unenrollCurrentUserFactors(page);
    }

    await page.evaluate(() => localStorage.clear());
    await loginWithMfa(page, 'bendahara@kir2.test', '/admin');
    try {
      await page.goto('/admin/tagihan/tarif');
      await expect(page).toHaveURL(/\/403/);
      await page.goto('/admin');
      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
    } finally {
      await unenrollCurrentUserFactors(page);
    }

    await page.evaluate(() => localStorage.clear());
    await loginWithMfa(page, 'super_admin@kir2.test', '/admin/pengaturan/peran');
    try {
      await page.getByRole('tab', { name: 'Akses menu' }).click();
      await page.getByRole('button', { name: 'Kembalikan semua ke bawaan' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Kembalikan', exact: true }).click();
      await expect(page.getByText(/dikembalikan ke bawaan/)).toBeVisible({ timeout: 15_000 });
      await expect(page.getByRole('checkbox', { name: /Bendahara dapat membuka Tarif IPL/ })).toBeChecked();
    } finally {
      await unenrollCurrentUserFactors(page);
    }
  });

  test('the RBAC tabs fit a 320px phone and pass axe', async ({ page }) => {
    await loginWithMfa(page, 'super_admin@kir2.test', '/admin/pengaturan/peran');
    try {
      await page.setViewportSize({ width: 320, height: 700 });
      for (const tab of ['Penugasan', 'Peran kustom', 'Akses menu', 'Matriks bawaan']) {
        await page.getByRole('tab', { name: tab }).click();
        await page.waitForTimeout(600);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, `${tab} scrolls sideways at 320px`).toBeLessThanOrEqual(0);
        await expectNoA11yViolations(page);
      }
    } finally {
      await unenrollCurrentUserFactors(page);
    }
  });
});
