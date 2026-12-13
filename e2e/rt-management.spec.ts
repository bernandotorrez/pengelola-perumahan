import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

test('super admin adds, renames, deactivates and reactivates an RT', async ({ page }) => {
  test.setTimeout(120_000);
  const number = 60 + (Date.now() % 39);
  const padded = String(number).padStart(2, '0');
  const renamed = `RT Mawar ${padded}`;

  await loginWithMfa(page, 'super_admin@kir2.test', '/admin/struktur');
  try {
    const main = page.getByRole('main');
    await main.getByRole('tab', { name: /^RT \(/ }).click();

    await main.getByRole('button', { name: 'Tambah RT' }).click();
    const add = page.getByRole('dialog', { name: 'Tambah RT Baru' });
    await add.getByLabel(/Nomor RT/).fill(String(number));
    await add.getByRole('button', { name: 'Simpan' }).click();
    await expect(page.getByText('RT berhasil ditambahkan.')).toBeVisible({ timeout: 10_000 });

    const row = main.getByRole('row', { name: new RegExp(`RT ${padded}`) });
    await expect(row).toBeVisible();

    await row.getByRole('button', { name: new RegExp(`Ubah nama RT ${padded}`) }).click();
    const rename = page.getByRole('dialog', { name: new RegExp(`Ubah nama RT ${padded}`) });
    await rename.getByLabel(/Nama tampilan/).fill(renamed);
    await rename.getByRole('button', { name: 'Simpan' }).click();
    await expect(page.getByText('Nama RT disimpan.')).toBeVisible({ timeout: 10_000 });
    const renamedRow = main.getByRole('row', { name: new RegExp(renamed) });
    await expect(renamedRow).toBeVisible();
    await expect(renamedRow.getByText('Aktif', { exact: true })).toBeVisible();

    await renamedRow.getByRole('button', { name: `Nonaktifkan ${renamed}` }).click();
    const confirm = page.getByRole('dialog', { name: new RegExp(`Nonaktifkan ${renamed}\\?`) });
    await page.waitForTimeout(800); // let the previous toast and dialog animations settle before axe samples colours
    await expectNoA11yViolations(page);
    await confirm.getByRole('button', { name: 'Nonaktifkan RT' }).click();
    await expect(page.getByText('RT dinonaktifkan.')).toBeVisible({ timeout: 10_000 });
    await expect(renamedRow.getByText('Nonaktif', { exact: true })).toBeVisible();

    // An inactive RT is no longer offered for new blocks.
    await main.getByRole('tab', { name: /^Blok/ }).click();
    await main.getByRole('button', { name: /Tambah Blok/ }).click();
    await page.getByRole('dialog').getByRole('combobox', { name: /RT/ }).click();
    await expect(page.getByRole('option', { name: renamed })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');

    await main.getByRole('tab', { name: /^RT \(/ }).click();
    await renamedRow.getByRole('button', { name: `Aktifkan ${renamed}` }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Aktifkan RT' }).click();
    await expect(page.getByText('RT diaktifkan kembali.')).toBeVisible({ timeout: 10_000 });
    await expect(renamedRow.getByText('Aktif', { exact: true })).toBeVisible();
  } finally {
    await unenrollCurrentUserFactors(page);
  }
});

test('an RT with an active head cannot be deactivated and explains why', async ({ page }) => {
  test.setTimeout(90_000);
  await loginWithMfa(page, 'super_admin@kir2.test', '/admin/struktur');
  try {
    const main = page.getByRole('main');
    await main.getByRole('tab', { name: /^RT \(/ }).click();
    await main.getByRole('button', { name: /^Nonaktifkan RT 03/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Nonaktifkan RT' }).click();
    await expect(page.getByText(/masih memiliki keluarga aktif|masih memiliki Ketua RT aktif/)).toBeVisible({
      timeout: 10_000,
    });
  } finally {
    await unenrollCurrentUserFactors(page);
  }
});
