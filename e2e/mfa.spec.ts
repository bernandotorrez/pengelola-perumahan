import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { generateTotpCode, getStoredMfaSecret, loginWithMfa } from './helpers/mfa';

const SUPABASE_URL = 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';

async function unenrollCurrentUserFactors(page: import('@playwright/test').Page) {
  await page.evaluate(
    async ({ url, key }) => {
      const storageKey = Object.keys(localStorage).find((k) => k.endsWith('-auth-token'));
      if (!storageKey) return;
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const session = JSON.parse(raw) as { access_token?: string };
      if (!session.access_token) return;

      const res = await fetch(`${url}/auth/v1/user`, {
        headers: { Authorization: `Bearer ${session.access_token}`, apikey: key },
      });
      if (!res.ok) return;
      const user = (await res.json()) as { factors?: Array<{ id: string }> };
      for (const f of user.factors ?? []) {
        await fetch(`${url}/auth/v1/factors/${f.id}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${session.access_token}`, apikey: key },
        });
      }
    },
    { url: SUPABASE_URL, key: SUPABASE_ANON_KEY },
  );
}

test('board user without MFA enrolls TOTP, accesses /admin, and challenges on next login', async ({
  page,
}) => {
  await loginWithMfa(page, 'bendahara@kir2.test', '/admin');
  await expect(page.getByRole('heading', { level: 1, name: 'Dasbor Pengurus' })).toBeVisible();
  await expectNoA11yViolations(page);

  // Clear browser session and sign in again to verify aal1 -> /mfa-verifikasi
  await page.evaluate(() => localStorage.clear());

  await page.goto('/masuk');
  await page.getByLabel(/Email/).fill('bendahara@kir2.test');
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/masuk'), { timeout: 15_000 });

  await page.goto('/admin');
  await expect(page).toHaveURL(/\/mfa-verifikasi/, { timeout: 15_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Verifikasi Dua Langkah' })).toBeVisible();
  await expectNoA11yViolations(page);

  const secret = getStoredMfaSecret('bendahara@kir2.test');
  expect(secret).toBeTruthy();
  await page.getByLabel(/Kode 6 digit/).fill(generateTotpCode(secret!));
  await page.getByRole('button', { name: 'Verifikasi' }).click();

  await expect(page).toHaveURL(/\/admin/, { timeout: 15_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Dasbor Pengurus' })).toBeVisible();

  await unenrollCurrentUserFactors(page);
});
