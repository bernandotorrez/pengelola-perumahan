import { expect, test, type Page } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { generateTotpCode, unenrollCurrentUserFactors } from './helpers/mfa';

const PORT = 4173;
const host = (slug: string) => `http://${slug}.localhost:${PORT}`;

async function signIn(page: Page, origin: string, email: string) {
  await page.goto(`${origin}/masuk`);
  await page.getByLabel(/Email/).fill(email);
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk' }).click();
}

test.describe('subdomain per estate', () => {
  test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || isMobile, '*.localhost resolution');
  test.setTimeout(120_000);

  test('the sign-in page is branded with the estate of the subdomain', async ({ page }) => {
    await page.goto(`${host('demo')}/masuk`);
    await expect(page.getByRole('heading', { level: 1, name: 'Masuk' })).toBeVisible();
    await expect(page.getByText(/Perumahan Demo/).first()).toBeVisible();
    await expectNoA11yViolations(page);

    await page.goto(`${host('kir2')}/masuk`);
    await expect(page.getByText(/Perumahan KIR 2/).first()).toBeVisible();
  });

  test('an unknown subdomain shows a friendly not-found screen', async ({ page }) => {
    await page.goto(`${host('tidak-ada-ini')}/masuk`);
    await expect(page.getByRole('heading', { level: 1, name: 'Perumahan tidak ditemukan' })).toBeVisible();
    await expectNoA11yViolations(page);
  });

  test('a resident signing in on another estate subdomain is pointed to their own', async ({ page }) => {
    await signIn(page, host('demo'), 'warga.c12@kir2.test');
    await expect(page.getByRole('heading', { name: /Akun ini terdaftar di Perumahan kir2/ })).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByRole('link', { name: /Buka alamat perumahan saya/ })).toHaveAttribute(
      'href',
      /kir2\.localhost/,
    );
    await expectNoA11yViolations(page);
  });

  test('the same resident works normally on their own subdomain', async ({ page }) => {
    await signIn(page, host('kir2'), 'warga.c12@kir2.test');
    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible({ timeout: 20_000 });
    await expect(page).toHaveURL(new RegExp(`kir2\\.localhost:${PORT}/?$`));
  });
});

test.describe('platform console', () => {
  test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || isMobile, 'desktop flow');
  test.setTimeout(180_000);

  test('platform admin enrols MFA, creates an estate, deactivates it and loses no isolation', async ({ page }) => {
    const suffix = Date.now().toString().slice(-6);
    const slug = `uji-${suffix}`;
    const name = `Perumahan Uji ${suffix}`;

    await signIn(page, `http://127.0.0.1:${PORT}`, 'platform@satupagar.test');
    await page.waitForURL(/\/platform/, { timeout: 20_000 });

    try {
      const enrol = page.getByRole('heading', { level: 1, name: 'Aktifkan verifikasi dua langkah' });
      const list = page.getByRole('heading', { level: 1, name: 'Perumahan', exact: true });
      await expect(enrol.or(list)).toBeVisible({ timeout: 20_000 });
      if (await enrol.isVisible()) {
        const secret = (await page.getByTestId('mfa-secret').innerText()).trim();
        await page.getByLabel(/Kode 6 digit/).fill(generateTotpCode(secret));
        await page.getByRole('button', { name: 'Aktifkan verifikasi dua langkah' }).click();
        await page.waitForURL(/\/platform\/?$/, { timeout: 20_000 });
      }

      const main = page.getByRole('main');
      await expect(main.getByRole('heading', { level: 1, name: 'Perumahan' })).toBeVisible({ timeout: 15_000 });
      await expect(main.getByText('kir2')).toBeVisible();
      await expectNoA11yViolations(page);

      await main.getByRole('button', { name: 'Buat perumahan' }).click();
      const dialog = page.getByRole('dialog', { name: 'Buat perumahan' });
      await dialog.getByLabel(/Slug/).fill('www');
      await dialog.getByLabel(/Nama perumahan/).fill(name);
      await dialog.getByRole('button', { name: 'Buat perumahan' }).click();
      await expect(dialog.getByText(/dicadangkan untuk sistem/)).toBeVisible();

      await dialog.getByLabel(/Slug/).fill(slug);
      await dialog.getByLabel(/Kota/).fill('Bekasi');
      await dialog.getByRole('button', { name: 'Buat perumahan' }).click();
      await expect(page.getByText(new RegExp(`${name} berhasil dibuat`))).toBeVisible({ timeout: 15_000 });
      await page.getByRole('button', { name: 'Nanti saja' }).click();
      await expect(main.getByText(slug)).toBeVisible();

      // The new estate is reachable on its own subdomain.
      const other = await page.context().newPage();
      await other.goto(`${host(slug)}/masuk`);
      await expect(other.getByText(new RegExp(name)).first()).toBeVisible({ timeout: 15_000 });

      // Deactivating it shows the inactive screen on that subdomain.
      await main.getByRole('button', { name: `Nonaktifkan ${name}` }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Nonaktifkan' }).click();
      await expect(page.getByText(`${name} dinonaktifkan.`)).toBeVisible({ timeout: 15_000 });
      await other.reload();
      await expect(other.getByRole('heading', { level: 1, name: 'Perumahan sedang dinonaktifkan' })).toBeVisible({
        timeout: 15_000,
      });
      await other.close();
    } finally {
      await unenrollCurrentUserFactors(page);
    }
  });

  test('an estate admin cannot open the platform console', async ({ page }) => {
    await signIn(page, `http://127.0.0.1:${PORT}`, 'warga.c12@kir2.test');
    await page.waitForURL((u) => !u.pathname.startsWith('/masuk'), { timeout: 20_000 });
    await page.goto(`http://127.0.0.1:${PORT}/platform`);
    await expect(page).toHaveURL(/\/403/);
  });
});
