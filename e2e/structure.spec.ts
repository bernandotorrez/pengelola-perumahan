import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

test('the invitation card downloads with its QR code under the production CSP', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await loginWithMfa(page, 'super_admin@kir2.test', '/admin/struktur');
  try {
    const house = page.getByRole('row').filter({
      has: page.getByText('A-1', { exact: true }),
    });
    await house.getByRole('button', { name: 'Buat Kode' }).click();
    const dialog = page.getByRole('dialog', { name: 'Kode Undangan Rumah A-1' });
    await expect(dialog.getByTestId('unit-invite-code')).toBeVisible();
    await expectNoA11yViolations(page);

    const headers = await readFile(new URL('../public/_headers', import.meta.url), 'utf8');
    const policy = headers.match(/^\s*Content-Security-Policy: (.+)$/m)?.[1];
    if (!policy) throw new Error('Missing production CSP in public/_headers');

    // Apply the deployment policy before the lazy PDF import, after the Vite app has loaded.
    // Meta CSP does not support frame-ancestors. Keep the local Supabase test connection available.
    const violations = await page.evaluateHandle((productionPolicy) => {
      const blockedPdfResources: string[] = [];
      document.addEventListener('securitypolicyviolation', (event) => {
        if (event.blockedURI === 'data' || event.blockedURI === 'wasm-eval') {
          blockedPdfResources.push(event.effectiveDirective);
        }
      });
      const meta = document.createElement('meta');
      meta.httpEquiv = 'Content-Security-Policy';
      meta.content = productionPolicy
        .replace("; frame-ancestors 'none'", '')
        .replace('connect-src ', 'connect-src http://127.0.0.1:54321 ');
      document.head.append(meta);
      return blockedPdfResources;
    }, policy);

    const [download] = await Promise.all([
      page.waitForEvent('download', { timeout: 15_000 }),
      dialog.getByRole('button', { name: 'Unduh Kartu Undangan (PDF + QR)' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('undangan-A-1.pdf');
    const contents = await readFile(await download.path(), 'latin1');
    expect(contents.startsWith('%PDF-')).toBe(true);
    expect(contents).toContain('/Subtype /Image');
    expect(await violations.jsonValue()).toEqual([]);
  } finally {
    await unenrollCurrentUserFactors(page);
  }
});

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
