import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

test('super admin can add a house by number or by its full label', async ({ page }) => {
  test.setTimeout(90_000);
  await loginWithMfa(page, 'super_admin@kir2.test', '/admin/struktur');
  try {
    const main = page.getByRole('main');
    const table = main.getByRole('region', { name: 'Tabel rumah' });
    await expect(table.getByText('A-1', { exact: true })).toBeVisible();
    const cells = new Set(await table.getByRole('cell').allTextContents());
    let number = 11;
    while (cells.has(`A-${number}`) || cells.has(`A-${number}A`)) number += 1;

    const addHouse = main.getByRole('button', { name: 'Tambah Rumah', exact: true });
    const dialog = page.getByRole('dialog', { name: 'Tambah Rumah Baru' });
    const numberInput = dialog.getByRole('textbox', { name: /Nomor Rumah/ });
    const save = dialog.getByRole('button', { name: 'Simpan' });

    await addHouse.click();
    await dialog.getByRole('combobox', { name: /Blok/ }).click();
    await page.getByRole('option', { name: 'Blok A', exact: true }).click();

    await numberInput.fill(`B-${number}`);
    await save.click();
    await expect(dialog.getByRole('alert')).toContainText('gunakan kode blok yang dipilih');
    await expect(numberInput).toBeFocused();
    await expect(numberInput).toHaveAttribute('aria-invalid', 'true');
    await expectNoA11yViolations(page);

    await numberInput.fill(` a-${number} `);
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    await save.click();
    await expect(dialog).toBeHidden();
    await expect(table.getByText(`A-${number}`, { exact: true })).toBeVisible();

    await addHouse.click();
    await numberInput.fill(`${number}A`);
    await save.click();
    await expect(dialog).toBeHidden();
    await expect(table.getByText(`A-${number}A`, { exact: true })).toBeVisible();
  } finally {
    await unenrollCurrentUserFactors(page);
  }
});
