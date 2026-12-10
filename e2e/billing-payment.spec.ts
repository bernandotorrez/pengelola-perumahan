import { expect, test } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa } from './helpers/mfa';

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

test.describe.configure({ mode: 'serial' });

test('billing E2E: resident pays advance bill -> bendahara approves -> public QR receipt valid', async ({
  page,
}) => {
  // 1. Resident Bu Sari (C-12) navigates to /tagihan/bayar and creates an advance bill if needed
  await page.goto('/masuk');
  await page.getByLabel(/Email/).fill('warga.c12@kir2.test');
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/masuk'), { timeout: 15_000 });

  await page.goto('/tagihan/bayar');
  await expect(page.getByRole('heading', { name: /Bayar Tagihan IPL/i })).toBeVisible({
    timeout: 15_000,
  });

  // Ensure at least one unpaid bill exists by clicking "Tambahkan Tagihan" advance month
  await page.getByRole('button', { name: 'Tambahkan Tagihan' }).click();
  await expect(page.getByText(/ditambahkan/i)).toBeVisible({ timeout: 10_000 });

  await page.getByRole('button', { name: 'Lanjut ke Info Transfer' }).click();
  await expect(page.getByText('7410889900')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Saya Sudah Transfer' }).click();

  await page.getByLabel('Pilih file').setInputFiles({
    name: 'bukti-e2e.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 e2e test proof'),
  });
  await page.getByRole('button', { name: 'Kirim Bukti Pembayaran' }).click();
  await expect(page.getByRole('heading', { name: 'Bukti Pembayaran Terkirim' })).toBeVisible({
    timeout: 15_000,
  });
  await page.evaluate(() => localStorage.clear());

  // 2. Bendahara logs in with MFA, opens /admin/tagihan/verifikasi, and approves C-12 payment
  await loginWithMfa(page, 'bendahara@kir2.test', '/admin/tagihan/verifikasi');
  try {
    await page.getByPlaceholder(/Cari rumah/).fill('C-12');
    await expect(page.getByText(/C-12 · Bu Sari/).first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: /Setujui/ }).click();
    await expect(page.getByText(/Pembayaran disetujui/)).toBeVisible({ timeout: 15_000 });
  } finally {
    await unenrollCurrentUserFactors(page);
    await page.evaluate(() => localStorage.clear());
  }

  // 3. Resident views receipt -> opens public verification URL without session
  await page.goto('/masuk');
  await page.getByLabel(/Email/).fill('warga.c12@kir2.test');
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/masuk'), { timeout: 15_000 });

  await page.goto('/tagihan/riwayat');
  const receiptLink = page.getByRole('link', { name: /Kuitansi/ }).first();
  await expect(receiptLink).toBeVisible({ timeout: 15_000 });
  await receiptLink.click();

  const verifyLink = page.getByRole('link', { name: 'Buka halaman verifikasi publik' });
  await expect(verifyLink).toBeVisible({ timeout: 15_000 });
  const href = await verifyLink.getAttribute('href');
  expect(href).toBeTruthy();

  await page.evaluate(() => localStorage.clear());
  await page.goto(href!);
  await expect(page.getByText('Kuitansi Resmi & Sah')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('C-12')).toBeVisible();
  await expectNoA11yViolations(page);
});
