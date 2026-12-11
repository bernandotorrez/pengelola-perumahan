import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

test('registration links show the review status to visitors', async ({ page }) => {
  await page.goto('/daftar');
  await page.getByRole('link', { name: 'Kebijakan Privasi', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Kebijakan Privasi', exact: true })).toBeVisible();
  await expect(page.getByText('Dokumen sedang ditinjau pengurus.')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Siapa kami/i })).toHaveCount(0);
  await expectNoA11yViolations(page);

  await page.getByRole('link', { name: 'Syarat Penggunaan', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Syarat Penggunaan', exact: true })).toBeVisible();
  await expect(page.getByText('Dokumen sedang ditinjau pengurus.')).toBeVisible();
  await expectNoA11yViolations(page);
});

test('a board member can review both drafts with the open fields intact', async ({ page }) => {
  await loginWithMfa(page, 'super_admin@kir2.test', '/admin');
  try {
    await page.goto('/akun/privasi');
    await page.getByRole('link', { name: 'Kebijakan Privasi', exact: true }).click();
    await expect(page.getByText('Draf untuk ditinjau pengurus', { exact: true })).toBeVisible();
    await expect(
      page.getByText('[nama], [nomor WhatsApp], [email]', { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: /Berapa lama data disimpan/i })).toBeVisible();
    await expectNoA11yViolations(page);

    await page.getByRole('link', { name: 'Syarat Penggunaan', exact: true }).click();
    await expect(page.getByText('Draf untuk ditinjau pengurus', { exact: true })).toBeVisible();
    await expect(page.getByText('[nama, nomor, email]', { exact: false })).toBeVisible();
    await expectNoA11yViolations(page);
  } finally {
    await unenrollCurrentUserFactors(page);
  }
});
