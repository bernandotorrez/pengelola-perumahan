import { expect, test, type Page } from '@playwright/test';
import { expectNoA11yViolations } from './helpers/axe';
import { loginWithMfa, unenrollCurrentUserFactors } from './helpers/mfa';

async function loginResident(page: Page) {
  await page.goto('/masuk');
  await page.getByLabel(/Email/).fill('warga.c12@kir2.test');
  await page.getByLabel(/Kata sandi/).fill('Password123!');
  await page.getByRole('button', { name: 'Masuk' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/masuk'), { timeout: 15_000 });
}

async function setInstallments(page: Page, on: boolean) {
  await loginWithMfa(page, 'bendahara@kir2.test', '/admin/tagihan/tarif');
  try {
    const toggle = page.getByRole('switch', { name: 'Izinkan warga mencicil IPL' });
    await expect(toggle).toBeVisible({ timeout: 15_000 });
    if ((await toggle.isChecked()) !== on) {
      await toggle.click();
      await page.getByRole('button', { name: 'Simpan Pengaturan Cicilan' }).click();
      await expect(page.getByText('Pengaturan cicilan disimpan.')).toBeVisible({ timeout: 15_000 });
    }
  } finally {
    await unenrollCurrentUserFactors(page);
    await page.evaluate(() => localStorage.clear());
  }
}

test('installments E2E: resident pays part of a bill -> bendahara approves -> bill shows Dicicil', async ({
  page,
}) => {
  test.setTimeout(180_000);

  // 1. Bendahara turns installments on for the estate.
  await setInstallments(page, true);

  // 2. Resident adds an advance month and pays 50.000 of it as a flexible installment.
  await loginResident(page);
  await page.goto('/tagihan/bayar');
  await expect(page.getByRole('heading', { name: /Bayar Tagihan IPL/i })).toBeVisible({ timeout: 15_000 });
  await page.getByRole('button', { name: 'Tambahkan Tagihan' }).click();
  await expect(page.getByText(/ditambahkan/i)).toBeVisible({ timeout: 10_000 });

  // The installment choice needs exactly one bill: keep only the newest one ticked.
  const boxes = page.getByRole('checkbox');
  const count = await boxes.count();
  for (let i = 0; i < count - 1; i++) {
    if (await boxes.nth(i).isChecked()) await boxes.nth(i).click();
  }
  await page.getByRole('radio', { name: /Cicilan fleksibel/ }).click();
  await page.getByRole('textbox', { name: /Nominal/ }).first().fill('50000');
  await expect(page.getByText(/Setelah ini sisa/)).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByRole('button', { name: 'Lanjut ke Info Transfer' }).click();
  await expect(page.getByText('7410889900')).toBeVisible({ timeout: 10_000 });
  await page.getByRole('button', { name: 'Saya Sudah Transfer' }).click();
  await page.getByLabel('Pilih file').setInputFiles({
    name: 'bukti-cicilan.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.4 e2e installment proof'),
  });
  await page.getByRole('button', { name: 'Kirim Bukti Pembayaran' }).click();
  await expect(page.getByRole('heading', { name: 'Bukti Pembayaran Terkirim' })).toBeVisible({
    timeout: 15_000,
  });
  await page.evaluate(() => localStorage.clear());

  // 3. Bendahara approves it and sees the house on the installments page.
  await loginWithMfa(page, 'bendahara@kir2.test', '/admin/tagihan/verifikasi');
  try {
    await page.getByPlaceholder(/Cari rumah/).fill('C-12');
    await expect(page.getByText(/C-12 · Bu Sari/).first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: /Setujui/ }).click();
    await expect(page.getByText(/Pembayaran disetujui/)).toBeVisible({ timeout: 15_000 });

    await page.goto('/admin/tagihan/cicilan');
    await expect(page.getByRole('heading', { name: 'Cicilan IPL' }).first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText(/Rumah C-12/).first()).toBeVisible({ timeout: 15_000 });
    await expectNoA11yViolations(page);

    await page.goto('/admin/tagihan/tarif');
    // Axe is skipped here: the existing rates table on this page already trips scrollable-region-focusable on phones.
    await expect(page.getByRole('switch', { name: 'Izinkan warga mencicil IPL' })).toBeVisible({
      timeout: 15_000,
    });
  } finally {
    await unenrollCurrentUserFactors(page);
    await page.evaluate(() => localStorage.clear());
  }

  // 4. Resident sees the bill as Dicicil with progress.
  await loginResident(page);
  await page.goto('/tagihan');
  await expect(page.getByText('Dicicil').first()).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('progressbar', { name: 'Progres pembayaran' }).first()).toBeVisible();
  await expectNoA11yViolations(page);
  await page.evaluate(() => localStorage.clear());

  // 5. Clean up: switch installments off again so other specs keep the default.
  await setInstallments(page, false);
});
