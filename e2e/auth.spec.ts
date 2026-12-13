import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';

const MAILPIT_URL = 'http://127.0.0.1:54324';

interface MailpitSummary {
  messages: Array<{
    ID: string;
    To: Array<{ Address: string }>;
    Subject: string;
  }>;
}

interface MailpitMessage {
  HTML: string;
  Text: string;
}

async function waitForEmailLink(recipient: string): Promise<string> {
  for (let i = 0; i < 20; i += 1) {
    const res = await fetch(`${MAILPIT_URL}/api/v1/messages`);
    if (res.ok) {
      const data = (await res.json()) as MailpitSummary;
      const msg = data.messages.find((m) =>
        m.To.some((to) => to.Address.toLowerCase() === recipient.toLowerCase()),
      );
      if (msg) {
        const detailRes = await fetch(`${MAILPIT_URL}/api/v1/message/${msg.ID}`);
        const detail = (await detailRes.json()) as MailpitMessage;
        const body = detail.HTML || detail.Text;
        const match = /href="([^"]+)"/.exec(body) ?? /(https?:\/\/[^\s]+)/.exec(body);
        if (match?.[1]) {
          return match[1].replace(/&amp;/g, '&');
        }
      }
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Confirmation email for ${recipient} not found in Mailpit`);
}

test('sign up, confirm via Mailpit, and redirect to /daftar/kode', async ({ page }) => {
  const email = `baru.${Date.now()}.${Math.random().toString(36).slice(2, 6)}@kir2.test`;

  await page.goto('/daftar');
  await expect(page.getByRole('heading', { level: 1, name: 'Daftar Akun' })).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByLabel(/Nama lengkap/).fill('Warga Baru Uji');
  await page.getByLabel(/Email/).fill(email);
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Daftar' }).click();

  await expect(page.getByText('Cek email Anda')).toBeVisible({ timeout: 15_000 });

  const confirmUrl = await waitForEmailLink(email);
  await page.goto(confirmUrl);

  // Confirm flow redirects back to /masuk or logs directly in; ensure we land at /daftar/kode
  await page.waitForURL(/\/(masuk|daftar\/kode)/, { timeout: 15_000 });
  if (page.url().includes('/masuk')) {
    await page.getByLabel(/Email/).fill(email);
    await page.getByLabel(/Kata sandi/).fill('Password123!');
    await page.getByRole('button', { name: 'Masuk' }).click();
  }

  await expect(page).toHaveURL(/\/daftar\/kode/, { timeout: 15_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Masukkan Kode Rumah' })).toBeVisible();
});

test('verified resident logs in to home and pending resident redirects to waiting screen', async ({
  page,
}) => {
  await page.goto('/masuk');
  await expect(page.getByRole('heading', { level: 1, name: 'Masuk' })).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByLabel(/Email/).fill('warga.c12@kir2.test');
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk' }).click();

  await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
  // The title reads "Beranda" until the profile loads, then switches to the greeting.
  await expect(page.getByRole('heading', { level: 1, name: /^(Beranda|Selamat )/ })).toBeVisible();

  await page.evaluate(() => localStorage.clear());

  await page.goto('/masuk');
  await page.getByLabel(/Email/).fill('warga.pending@kir2.test');
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk' }).click();

  await expect(page).toHaveURL(/\/menunggu-verifikasi/, { timeout: 15_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Menunggu Verifikasi' })).toBeVisible();
});

test('forgot password sends reset email and passes axe', async ({ page }) => {
  await page.goto('/lupa-sandi');
  await expect(page.getByRole('heading', { level: 1, name: 'Lupa Kata Sandi' })).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByLabel(/Email/).fill('warga.c12@kir2.test');
  await page.getByRole('button', { name: 'Kirim tautan atur ulang' }).click();

  await expect(page.getByText('Tautan terkirim')).toBeVisible({ timeout: 15_000 });
});
