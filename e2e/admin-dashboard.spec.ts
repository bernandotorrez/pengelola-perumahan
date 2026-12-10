import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

test('treasurer dashboard links to its verification queue', async ({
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

  } finally {
    await unenrollCurrentUserFactors(page);
  }
});
