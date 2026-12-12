import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

test('ketua RT sees the resident directory with stats, filters and the family detail link', async ({
  page,
}) => {
  await loginWithMfa(page, 'ketua_rt3@kir2.test', '/admin/warga');
  try {
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 1, name: 'Daftar Warga' })).toBeVisible();
    await expect(main.getByRole('link', { name: 'Bu Sari' })).toBeVisible({ timeout: 15_000 });
    await expect(main.getByText('Kepala keluarga (KK)')).toBeVisible();

    await main.getByLabel('Cari nama warga atau nomor rumah').fill('Siti');
    await expect(main.getByRole('link', { name: 'Siti Lestari' })).toBeVisible();
    await expect(main.getByRole('link', { name: 'Bu Sari' })).toHaveCount(0);
    await expectNoA11yViolations(page);
  } finally {
    await unenrollCurrentUserFactors(page);
  }
});
