import { expect, type Page } from '@playwright/test';
import { generateTotpCode } from './mfa';

/** Signs in as the dev platform admin and enrols MFA when needed; ends on the /platform list. */
export async function loginPlatformAdmin(page: Page, origin = 'http://127.0.0.1:4173'): Promise<void> {
  await page.goto(`${origin}/masuk`);
  await page.getByLabel(/Email/).fill('platform@satupagar.test');
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.waitForURL(/\/platform/, { timeout: 20_000 });
  const enrol = page.getByRole('heading', { level: 1, name: 'Aktifkan verifikasi dua langkah' });
  const list = page.getByRole('heading', { level: 1, name: 'Perumahan', exact: true });
  await expect(enrol.or(list)).toBeVisible({ timeout: 20_000 });
  if (await enrol.isVisible()) {
    const secret = (await page.getByTestId('mfa-secret').innerText()).trim();
    await page.getByLabel(/Kode 6 digit/).fill(generateTotpCode(secret));
    await page.getByRole('button', { name: 'Aktifkan verifikasi dua langkah' }).click();
    await page.waitForURL(/\/platform\/?$/, { timeout: 20_000 });
  }
}
