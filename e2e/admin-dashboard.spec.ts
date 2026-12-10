import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

test('treasurer dashboard links to its verification queue and the compliance dashboard passes axe', async ({
  page,
}) => {
  await loginWithMfa(page, 'bendahara@kir2.test');
  try {
    const main = page.getByRole('main');
    await expect(
      main.getByRole('link', { name: 'Verifikasi pembayaran', exact: true }),
    ).toHaveAttribute('href', '/admin/tagihan/verifikasi');
    await expect(
      main.getByRole('heading', { name: 'Pembayaran menunggu verifikasi' }),
    ).toBeVisible();
    await expect(main.getByRole('heading', { name: 'Keluarga menunggu verifikasi' })).toHaveCount(
      0,
    );
    await expectNoA11yViolations(page);

    await main.getByRole('link', { name: 'Lihat dasbor kepatuhan' }).click();
    await expect(
      main.getByRole('heading', { name: 'Kepatuhan Pembayaran IPL', exact: true }),
    ).toBeVisible();
    await expect(main.getByRole('heading', { name: /Peta Kepatuhan Blok/ })).toBeVisible();
    await expect(main.getByRole('heading', { name: 'Kepatuhan per RT' })).toBeVisible();
    await expect(main.getByRole('heading', { name: 'Kepatuhan per blok' })).toBeVisible();
    await expectNoA11yViolations(page);
    await main.getByRole('button', { name: 'Lihat sebagai tabel' }).click();
    await expect(main.getByRole('region', { name: 'Tabel tren kepatuhan 12 bulan' })).toBeVisible();
    await expectNoA11yViolations(page);
    for (const [label, extension] of [
      ['Unduh Excel', 'xlsx'],
      ['Unduh PDF', 'pdf'],
    ]) {
      const [file] = await Promise.all([
        page.waitForEvent('download'),
        main.getByRole('button', { name: label }).click(),
      ]);
      expect(file.suggestedFilename()).toMatch(new RegExp(`\\.${extension}$`));
      expect(await file.failure()).toBeNull();
    }
  } finally {
    await unenrollCurrentUserFactors(page);
  }
});
