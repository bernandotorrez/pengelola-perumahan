import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa } from './helpers/mfa';

const SUPABASE_URL = 'http://127.0.0.1:54321';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const MAILPIT_API = 'http://127.0.0.1:54324/api/v1';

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

test('full resident onboarding: unit invite -> redeem -> submit household -> ketua RT verifies', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const uniqueSuffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  const uniqueEmail = `e2e.onb.${uniqueSuffix}@kir2.test`;
  const uniqueName = `Warga Uji ${uniqueSuffix}`;

  // 1. Ketua RT 03 logs in with MFA and generates an invite code for F-1 (RT 03)
  await loginWithMfa(page, 'ketua_rt3@kir2.test', '/admin/struktur');
  let inviteCode: string;
  try {
    await page.getByPlaceholder(/Cari blok/).fill('F-1');
    await page.getByRole('button', { name: 'Buat Kode' }).first().click();
    const codeEl = page.getByTestId('unit-invite-code');
    await expect(codeEl).toBeVisible({ timeout: 10_000 });
    inviteCode = (await codeEl.innerText()).trim();
    await page.getByRole('button', { name: 'Tutup dialog' }).click();
  } finally {
    await unenrollCurrentUserFactors(page);
    await page.evaluate(() => localStorage.clear());
  }

  // 2. New resident signs up, confirms via Mailpit, redeems unit code, and submits household
  await page.goto('/daftar');
  await page.getByLabel(/Nama lengkap/).fill(uniqueName);
  await page.getByLabel(/Email/).fill(uniqueEmail);
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Daftar' }).click();
  await expect(page.getByText(/Cek email/i)).toBeVisible({ timeout: 15_000 });

  let confirmUrl = '';
  for (let i = 0; i < 15; i += 1) {
    const res = await request.get(`${MAILPIT_API}/messages`);
    const json = (await res.json()) as {
      messages?: Array<{ ID: string; To?: Array<{ Address: string }> }>;
    };
    const msg = json.messages?.find((m) =>
      m.To?.some((t) => t.Address.toLowerCase() === uniqueEmail.toLowerCase()),
    );
    if (msg) {
      const detail = (await (await request.get(`${MAILPIT_API}/message/${msg.ID}`)).json()) as {
        HTML?: string;
        Text?: string;
      };
      const match = (detail.HTML || detail.Text || '').match(/https?:\/\/[^\s"'<>]+/);
      if (match) {
        confirmUrl = match[0].replace(/&amp;/g, '&');
        break;
      }
    }
    await page.waitForTimeout(400);
  }
  expect(confirmUrl).toBeTruthy();

  await page.goto(confirmUrl);
  await page.waitForURL(/\/(masuk|daftar\/kode)/, { timeout: 15_000 });
  if (page.url().includes('/masuk')) {
    await page.getByLabel(/Email/).fill(uniqueEmail);
    await page.getByLabel(/Kata sandi/).fill('Password123!');
    await page.getByRole('button', { name: 'Masuk' }).click();
  }
  await page.waitForURL(/\/daftar\/kode/, { timeout: 15_000 });
  await expectNoA11yViolations(page);

  await page.getByLabel(/Kode undangan rumah/).fill(inviteCode);
  await page.getByRole('button', { name: 'Hubungkan Rumah' }).click();
  await page.waitForURL(/\/daftar\/keluarga/, { timeout: 15_000 });
  await expectNoA11yViolations(page);

  await page.getByRole('button', { name: 'Lanjut' }).click();
  await page.getByRole('button', { name: 'Lanjut' }).click();
  await page.getByRole('button', { name: 'Kirim ke Ketua RT' }).click();
  await page.waitForURL(/\/menunggu-verifikasi/, { timeout: 15_000 });
  await expect(page.getByText(/sedang diperiksa Ketua RT/i)).toBeVisible();
  await expectNoA11yViolations(page);

  // 3. Ketua RT 03 approves the household
  await page.evaluate(() => localStorage.clear());
  await loginWithMfa(page, 'ketua_rt3@kir2.test', '/admin/warga/verifikasi');
  try {
    const targetCard = page.locator('article', { hasText: uniqueName });
    await expect(targetCard).toBeVisible({ timeout: 10_000 });
    await expectNoA11yViolations(page);

    await targetCard.getByRole('button', { name: 'Setujui KK' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Setujui KK' }).click();
    await expect(targetCard).toBeHidden({ timeout: 10_000 });
  } finally {
    await unenrollCurrentUserFactors(page);
  }

  // 4. The new resident exercises the right to erasure: delete the account with the password.
  await page.evaluate(() => localStorage.clear());
  await page.goto('/masuk');
  await page.getByLabel(/Email/).fill(uniqueEmail);
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/masuk'), { timeout: 15_000 });

  await page.goto('/akun/privasi');
  await page.getByRole('button', { name: 'Hapus akun saya' }).click();
  const dialog = page.getByRole('dialog', { name: 'Hapus akun secara permanen?' });
  await dialog.getByLabel(/Kata sandi Anda/).fill('Password123!');
  await dialog.getByRole('button', { name: 'Ya, hapus akun saya' }).click();
  await page.waitForURL(/\/masuk/, { timeout: 20_000 });

  // The account is gone: the same credentials no longer sign in.
  await page.getByLabel(/Email/).fill(uniqueEmail);
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(page.getByRole('alert')).toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/masuk/);
});
