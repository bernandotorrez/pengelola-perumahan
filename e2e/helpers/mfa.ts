import { expect, type Page } from '@playwright/test';
import * as OTPAuth from 'otpauth';

const mfaSecrets = new Map<string, string>();

export function generateTotpCode(secretBase32: string): string {
  const totp = new OTPAuth.TOTP({
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });
  return totp.generate();
}

export function getStoredMfaSecret(email: string): string | undefined {
  return mfaSecrets.get(email.toLowerCase());
}

export async function loginWithMfa(
  page: Page,
  email: string,
  targetPath = '/admin',
  password = 'Password123!',
): Promise<void> {
  await page.goto('/masuk');
  await page.getByLabel(/Email/).fill(email);
  await page.getByLabel(/Kata sandi/).fill(password);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/masuk'), { timeout: 15_000 });

  await page.goto(targetPath);
  await expect(page.locator('main h1').first()).toBeVisible({ timeout: 15_000 });

  if (page.url().includes('/akun/keamanan/mfa')) {
    const secretEl = page.getByTestId('mfa-secret');
    await expect(secretEl).toBeVisible({ timeout: 15_000 });
    const secret = (await secretEl.innerText()).trim();
    mfaSecrets.set(email.toLowerCase(), secret);

    const code = generateTotpCode(secret);
    await page.getByLabel(/Kode 6 digit/).fill(code);
    await page.getByRole('button', { name: 'Aktifkan verifikasi dua langkah' }).click();
    await expect(page).toHaveURL(new RegExp(targetPath.replace('/', '\\/')), { timeout: 15_000 });
    await expect(page.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
    return;
  }

  if (page.url().includes('/mfa-verifikasi')) {
    const secret = mfaSecrets.get(email.toLowerCase());
    if (!secret) {
      throw new Error(`No TOTP secret cached for ${email}; cannot complete MFA challenge`);
    }
    const code = generateTotpCode(secret);
    await page.getByLabel(/Kode 6 digit/).fill(code);
    await page.getByRole('button', { name: 'Verifikasi' }).click();
    await expect(page).toHaveURL(new RegExp(targetPath.replace('/', '\\/')), { timeout: 15_000 });
    await expect(page.locator('main h1').first()).toBeVisible({ timeout: 15_000 });
  }
}

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY =
  process.env.VITE_SUPABASE_ANON_KEY ??
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';

export async function unenrollCurrentUserFactors(page: Page) {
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
